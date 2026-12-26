<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;

/**
 * Decides where a connecting client continues from, and whether its recovery starts a new setup
 * attempt. Follows "Which position a client starts from" in contracts/messages.md and "Starting a
 * new setup attempt" in data-model.md. The share stays locked throughout.
 */
class Resynchronisation
{
    public function __construct(
        private readonly Journal $journal,
        private readonly SessionState $state,
        private readonly SetupAttempt $attempt,
        private readonly EventLogger $events,
    ) {}

    /**
     * @param  bool  $held  whether this request holds the session's connection
     * @return array{list<Item>, int} the items to send and the position they reach
     */
    public function resume(ShareContext $context, Participant $member, Session $session, ?int $position, bool $requested, bool $held): array
    {
        $lostPage = $position === null && ($session->applied_position !== null || $session->negotiation_used !== null);
        $earlier = $position !== null && $this->journal->isFromEarlierSession($session, $position);
        $from = $position ?? $session->start_position;

        $cause = match (true) {
            $requested => 'requested',
            $lostPage => 'page_lost',
            $earlier => 'earlier_session',
            $this->journal->isMissingAfter($session, $from, $context->now) => 'history_missing',
            default => null,
        };

        if ($cause !== null) {
            $this->events->record('resynchronised', $cause, null, $context->share->id, $context->now);
            $from = $held && $this->restartsSetup($context, $member, $lostPage)
                ? $this->joinOrRestart($context, $session)
                : $context->share->next_position - 1;
            $first = [$this->state->item($context, $member, 'resync', $from)];
        } else {
            $first = $position === null ? [$this->state->item($context, $member, 'state', $from)] : [];
        }

        $items = [...$first, ...$this->journal->after($session, $from, $context->now)];
        $reached = $items === [] ? $from : end($items)->position;
        $this->journal->markSent($session, $reached);

        return [$items, $reached];
    }

    /** Only an approved peer that lost its page or whose setup is unfinished affects the attempt. */
    private function restartsSetup(ShareContext $context, Participant $member, bool $lostPage): bool
    {
        $complete = $context->share->sender_confirmed && $context->share->receiver_confirmed;

        return $context->isApprovedPeer($member) && ($lostPage || ! $complete);
    }

    /** Returns the position just before the attempt that this peer now belongs to. */
    private function joinOrRestart(ShareContext $context, Session $session): int
    {
        $start = $context->share->negotiation_position - 1;

        if ($session->negotiation_used === $context->share->negotiation
            || $this->journal->isMissingAfter($session, max($start, $session->start_position), $context->now)) {
            $this->attempt->restart($context);
            $start = $context->share->negotiation_position - 1;
        }

        return $start;
    }
}
