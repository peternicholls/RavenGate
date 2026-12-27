<?php

namespace App\Signaling;

/**
 * Changes the share's current setup attempt. The rules for when are in Resynchronisation and
 * DirectConnection.
 */
class SetupAttempt
{
    public function __construct(private readonly Journal $journal) {}

    /** Moves to a new attempt and tells both approved peers. */
    public function restart(ShareContext $context): void
    {
        $this->advance($context);

        foreach ([$context->sender(), $context->approved()] as $peer) {
            if ($session = $context->session($peer)) {
                $this->journal->control($context, $session, ['type' => 'restart', 'negotiation' => $context->share->negotiation]);
            }
        }
    }

    /** Moves to a new attempt and clears the progress of the last one. */
    public function advance(ShareContext $context): void
    {
        $this->begin($context, $context->share->negotiation + 1);

        // Someone who had stepped back may have checked in some time ago, so their time to return starts now.
        foreach ($context->sessions->whereNotNull('direct_negotiation') as $session) {
            $session->update(['direct_negotiation' => null, 'present_until' => Presence::keptUntil($context->now)]);
        }
    }

    /** Records where the current attempt starts for a newly approved pair. */
    public function begin(ShareContext $context, ?int $negotiation = null): void
    {
        $context->share->update([
            'negotiation' => $negotiation ?? $context->share->negotiation,
            'negotiation_position' => $context->share->next_position,
            'offer_accepted' => false,
            'answer_accepted' => false,
            'sender_confirmed' => false,
            'receiver_confirmed' => false,
            'active_transfer_negotiation' => null,
            'sas_deadline' => null,
        ]);
    }
}
