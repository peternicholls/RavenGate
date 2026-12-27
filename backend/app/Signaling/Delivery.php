<?php

namespace App\Signaling;

use App\Models\Signaling\Session;
use App\Signaling\Enums\ConnectionMethod;
use App\Signaling\Enums\OpenStatus;
use App\Signaling\Enums\Role;
use Carbon\CarbonImmutable;

/** Opens a request to receive items, and reads the items that follow. Used by streams and polls. */
class Delivery
{
    public function __construct(
        private readonly ShareTransaction $transaction,
        private readonly Access $access,
        private readonly Journal $journal,
        private readonly SessionState $state,
        private readonly SessionAdmission $admission,
        private readonly ConnectionRegistry $registry,
        private readonly Resynchronisation $resynchronisation,
    ) {}

    public function open(Principal $principal, ConnectionMethod $method, ?int $position, bool $resync, ?string $claim, CarbonImmutable $endsAt): Opened
    {
        return $this->transaction->run($principal, function (ShareContext $context) use ($position) {
            $this->access->delivery($context);
            $this->journal->checkPosition($context, $context->ownSession(), $position);
        }, function (ShareContext $context) use ($method, $position, $resync, $claim, $endsAt) {
            $member = $context->member();
            $session = $context->ownSession();

            if ($session === null) {
                if ($context->share->completed_negotiation !== null || $member->role === Role::Receiver) {
                    // A receiver starts a session only by joining.
                    return $this->ended($context, $this->state->lastEnded($member), $position ?? 0);
                }
                $session = $this->admission->start($context, $member);
            }

            $opened = $this->registry->open($context, $session, $method, $endsAt, $claim);
            if ($opened->status === OpenStatus::Replacing) {
                // Returned, not thrown, so that the claim and the older request's closing are saved.
                return Refusal::replacing($opened->claim);
            }
            if ($opened->status === OpenStatus::Replaced) {
                return $opened->with($session->id, [Item::control(['type' => 'replaced'])], 0);
            }

            $this->journal->acknowledge($context, $session, $position);
            [$items, $reached] = $this->resynchronisation->resume(
                $context, $member, $session, $position, $resync, $opened->status === OpenStatus::Held,
            );

            return $opened->with($session->id, $items, $reached);
        });
    }

    /**
     * Reads what has been stored since a position, for the session's held request.
     *
     * @return array{list<Item>, int}
     */
    public function next(Principal $principal, int $sessionId, int $position): array
    {
        return $this->transaction->run($principal, $this->access->delivery(...), function (ShareContext $context) use ($sessionId, $position) {
            $session = $context->sessions->firstWhere('id', $sessionId);

            return $session === null
                ? [[], $position]
                : $this->resynchronisation->resume($context, $context->member(), $session, $position, false, true);
        }, contact: false);
    }

    /**
     * The last items for a session that ended while its request was held.
     *
     * @return list<Item>
     */
    public function last(Principal $principal, int $sessionId, int $position): array
    {
        return $this->transaction->run($principal, fn () => null, function (ShareContext $context) use ($sessionId, $position) {
            return $this->ended($context, Session::query()->lockForUpdate()->findOrFail($sessionId), $position)->items;
        }, contact: false);
    }

    private function ended(ShareContext $context, ?Session $session, int $position): Opened
    {
        $session ?? throw Refusal::conflict('no_session');

        return (new Opened(OpenStatus::Ended))->with($session->id, $this->state->ending($context, $session, $position), $position);
    }
}
