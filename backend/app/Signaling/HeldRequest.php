<?php

namespace App\Signaling;

use App\Signaling\Enums\CloseReason;
use App\Signaling\Enums\ConnectionStatus;
use App\Signaling\Enums\SessionStatus;
use App\Signaling\Enums\ShareStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Waits on behalf of a stream or poll. It checks the database at least every 250 ms with one plain
 * read, and takes locks only when there is something to do. It never sleeps inside a transaction.
 */
class HeldRequest
{
    private bool $released = false;

    /** Why the request ended, for the operational record. */
    private string $reason = 'error';

    private CarbonImmutable $contactAt;

    public function __construct(
        private readonly Clock $clock,
        private readonly Delivery $delivery,
        private readonly ConnectionRegistry $registry,
        private readonly ShareTransaction $transaction,
        private readonly Principal $principal,
        private readonly Opened $opened,
        private readonly CarbonImmutable $endsAt,
        private int $cursor = 0,
    ) {
        $this->cursor = $opened->cursor;
        $this->contactAt = $clock->now();

        // PHP may stop the script when the client disconnects, so make sure that the place is freed.
        ignore_user_abort(true);
        register_shutdown_function($this->release(...));
    }

    /**
     * Waits until there is something to send or a reason to stop.
     *
     * @param  callable(): bool  $connected  called on every pass; false means the client has gone
     * @return array{CloseReason, list<Item>}
     */
    public function wait(callable $connected): array
    {
        [$reason, $items] = $this->next($connected);
        $this->reason = $reason === CloseReason::Items ? 'error' : $reason->value;

        return [$reason, $items];
    }

    private function next(callable $connected): array
    {
        while (true) {
            $now = $this->clock->now();
            if ($this->principal->hasExpired($now)) {
                return [CloseReason::PrincipalExpired, []];
            }

            $seen = $this->look();
            if ($seen === null || $seen->session_status === SessionStatus::Ended->value) {
                return [CloseReason::SessionEnded, $this->delivery->last($this->principal, $this->opened->sessionId, $this->cursor)];
            }
            if ($seen->connection_status !== ConnectionStatus::Current->value) {
                return [CloseReason::Replaced, [Item::control(['type' => 'replaced'])]];
            }
            if ($this->hasTimeoutDue($seen, $now)) {
                $this->transaction->settle($this->principal, contact: false);

                continue;
            }
            if ($seen->last_position > $this->cursor) {
                try {
                    [$items, $reached] = $this->delivery->next($this->principal, $this->opened->sessionId, $this->cursor);
                } catch (Refusal) {
                    // The share ended a moment ago, so the next look finds the ended session.
                    continue;
                }
                if ($items !== []) {
                    $this->cursor = $reached;

                    return [CloseReason::Items, $items];
                }
            }
            if ($now >= $this->endsAt) {
                return [CloseReason::Lifetime, []];
            }
            if (! $connected()) {
                return [CloseReason::Disconnected, []];
            }
            if ($now >= $this->contactAt->addMilliseconds(Protocol::ms('contact_refresh') - Protocol::ms('stream_check'))) {
                $this->transaction->settle($this->principal);
                $this->contactAt = $now;
            }

            $this->clock->sleep(min(Protocol::ms('stream_check'), max(1, Clock::millisecondsUntil($now, $this->endsAt))));
        }
    }

    /** Frees the place. Safe to call more than once. */
    public function release(): void
    {
        if (! $this->released) {
            $this->released = true;
            $this->registry->release($this->opened->token, $this->principal->shareId, $this->reason);
        }
    }

    private function look(): ?object
    {
        return DB::table('signal_sessions as own')
            ->join('signal_participants as participant', 'participant.id', '=', 'own.participant_id')
            ->join('signal_shares as share', 'share.id', '=', 'participant.share_id')
            ->leftJoin('signal_connections as connection', fn ($join) => $join->on('connection.session_id', '=', 'own.id')->where('connection.token', $this->opened->token))
            ->where('own.id', $this->opened->sessionId)
            ->select(['own.status as session_status', 'own.last_position', 'connection.status as connection_status', 'share.status as share_status', 'share.expires_at'])
            ->selectSub(DB::table('signal_sessions as other')
                ->join('signal_participants as member', 'member.id', '=', 'other.participant_id')
                ->whereColumn('member.share_id', 'share.id')->where('other.status', SessionStatus::Active->value)
                ->selectRaw('min(other.present_until)'), 'first_timeout')
            ->first();
    }

    /** Whether the share or anyone's session in it is due to end. Times compare as text. */
    private function hasTimeoutDue(object $seen, CarbonImmutable $now): bool
    {
        return $seen->share_status === ShareStatus::Open->value
            && ($seen->expires_at <= Clock::sql($now) || ($seen->first_timeout !== null && $seen->first_timeout < Clock::sql($now)));
    }
}
