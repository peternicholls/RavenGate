<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;
use App\Models\Signaling\Share;
use App\Models\Signaling\SignalPrincipal;
use App\Signaling\Enums\SessionStatus;
use Closure;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Runs every change to a share. Step A applies overdue timeouts and records contact, and commits.
 * Step B then handles the request, so a refusal can never undo a timeout.
 *
 * Rows are locked in one order everywhere: principal, share, join throttle, session, capacity.
 */
class ShareTransaction
{
    // The first try and up to three more after a deadlock.
    public const ATTEMPTS = 4;

    public function __construct(
        private readonly Clock $clock,
        private readonly ProtectedHash $hash,
        private readonly Presence $presence,
        private readonly JoinGuard $guard,
    ) {}

    /**
     * @template T
     *
     * @param  Closure(ShareContext): void  $authorise  throws a Refusal that must not count as contact
     * @param  Closure(ShareContext): (T|Refusal)  $work  throwing a Refusal undoes step B; returning one keeps it
     * @return T
     */
    public function run(Principal $principal, Closure $authorise, Closure $work, bool $contact = true): mixed
    {
        $identity = $this->identity($principal);

        for ($round = 0; $round < 5; $round++) {
            $this->settle($principal, $authorise, $contact, $identity);

            $overdue = false;
            $result = DB::transaction(function () use ($principal, $identity, $authorise, $work, &$overdue) {
                $context = $this->load($principal, $identity);
                if ($overdue = $this->presence->hasOverdue($context)) {
                    return null;
                }
                $authorise($context);

                return $work($context);
            }, self::ATTEMPTS);

            if (! $overdue) {
                if ($result instanceof Refusal) {
                    throw $result;
                }

                return $result;
            }
        }

        throw new RuntimeException('Timeouts kept falling due while a request was handled.');
    }

    /** Step A alone. A live stream also uses it to record contact and to notice a peer's timeout. */
    public function settle(Principal $principal, ?Closure $authorise = null, bool $contact = true, ?int $identity = null): void
    {
        $identity ??= $this->identity($principal);

        $refusal = DB::transaction(function () use ($principal, $identity, $authorise, $contact) {
            $context = $this->load($principal, $identity);
            $this->presence->applyOverdue($context);

            try {
                $authorise && $authorise($context);
            } catch (Refusal $refusal) {
                return $refusal;
            }
            if ($authorise !== null) {
                $this->guard->release($context);
            }
            if ($contact && ($session = $context->ownSession())) {
                $this->presence->touch($session, $context->now);
            }

            return null;
        }, self::ATTEMPTS);

        if ($refusal !== null) {
            throw $refusal;
        }
    }

    /** Creates the row before the transaction, because a missing row cannot be locked. */
    private function identity(Principal $principal): int
    {
        $hash = $this->hash->identity($principal->issuer, $principal->subject);
        $find = fn () => SignalPrincipal::query()->where('identity_hash', $hash)->value('id');

        if (($id = $find()) === null) {
            SignalPrincipal::query()->insertOrIgnore(['identity_hash' => $hash]);
            $id = $find();
        }

        SignalPrincipal::query()->whereKey($id)->update(['last_seen_at' => Clock::sql($this->clock->now())]);

        return (int) $id;
    }

    private function load(Principal $principal, int $identity): ShareContext
    {
        return $this->loadShare($principal->shareId, $principal, SignalPrincipal::query()->lockForUpdate()->findOrFail($identity));
    }

    /** Applies overdue timeouts to one share without a request. */
    public function settleShare(string $shareId): void
    {
        DB::transaction(fn () => $this->presence->applyOverdue($this->loadShare($shareId, null, null)), self::ATTEMPTS);
    }

    private function loadShare(string $shareId, ?Principal $principal, ?SignalPrincipal $identity): ShareContext
    {
        $share = Share::query()->lockForUpdate()->find($shareId);
        $participants = $share === null ? collect() : Participant::query()->where('share_id', $share->id)->orderBy('id')->get()->toBase();
        $sessions = $participants->isEmpty() ? collect() : Session::query()
            ->whereIn('participant_id', $participants->pluck('id'))
            ->where('status', SessionStatus::Active->value)
            ->orderBy('id')->lockForUpdate()->get()->toBase();

        // Read the time after waiting for the locks, so that it never runs behind the stored data.
        return new ShareContext($principal, $identity, $share, $participants, $sessions, $this->clock->now());
    }
}
