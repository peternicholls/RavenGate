<?php

namespace App\Signaling;

use App\Models\Signaling\Connection;
use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;
use App\Signaling\Enums\ConnectionStatus;
use App\Signaling\Enums\DirectState;

/**
 * Handles what a browser says about its direct connection, following "Stepping back" in
 * data-model.md. The service cannot see that connection, so a report proves nothing and opens no
 * gate. The share must be locked.
 */
class DirectConnection
{
    public function __construct(private readonly SetupAttempt $attempt, private readonly EventLogger $events) {}

    /** @return array{direct: bool, waiting: bool, replaced: bool, next_ping_ms: int} */
    public function report(ShareContext $context, Participant $member, Session $session, DirectState $state, int $attempt): array
    {
        $current = $context->share->negotiation;
        if ($attempt > $current || ($attempt === $current && ! $context->isApprovedPeer($member))) {
            throw Refusal::conflict('not_ready');
        }

        $direct = false;
        if ($attempt === $current) {
            $state === DirectState::Connected
                ? $direct = $this->connected($context, $session)
                : $this->lost($context, $session);
        }

        return [
            'direct' => $direct,
            'waiting' => $session->last_position > ($session->applied_position ?? $session->start_position),
            'replaced' => ! $direct && $this->isHeldElsewhere($context, $session),
            'next_ping_ms' => Protocol::ms('direct_ping'),
        ];
    }

    private function connected(ShareContext $context, Session $session): bool
    {
        $share = $context->share;
        if (! $share->sender_confirmed || ! $share->receiver_confirmed) {
            throw Refusal::conflict('not_ready');
        }
        if ($session->direct_negotiation !== $share->negotiation) {
            $this->events->record('direct_connected', null, null, $share->id, $context->now);
        }

        return $session->update([
            'direct_negotiation' => $share->negotiation,
            'present_until' => $context->now->addMilliseconds(Protocol::ms('direct_period')),
        ]);
    }

    private function lost(ShareContext $context, Session $session): void
    {
        $share = $context->share;
        if ($share->completed_negotiation === $share->negotiation) {
            return;
        }
        if ($session->negotiation_used !== $share->negotiation) {
            throw Refusal::conflict('not_ready');
        }
        $this->events->record('direct_lost', null, null, $share->id, $context->now);
        $this->attempt->restart($context);
    }

    /** A client that has stepped back holds nothing, so any connection belongs to another tab or browser. */
    private function isHeldElsewhere(ShareContext $context, Session $session): bool
    {
        return Connection::query()->where('session_id', $session->id)->where('status', ConnectionStatus::Current->value)
            ->where('expires_at', '>', Clock::sql($context->now))->exists();
    }
}
