<?php

namespace App\Signaling;

use App\Models\Signaling\MessageId;
use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;

/**
 * The message and candidate limits. The share must be locked, and the message must be stored in the
 * same transaction, so that requests at the same moment cannot pass the limit together.
 */
class Quotas
{
    public function admit(ShareContext $context, Participant $participant, Session $session, Envelope $envelope): void
    {
        $this->admitMessage($context, $session);

        if ($envelope->type === 'ice_candidate') {
            $this->admitCandidates($participant, count($envelope->payload->candidates));
        }
    }

    /** Allows 60 messages in any 60 seconds. */
    public function admitMessage(ShareContext $context, Session $session): void
    {
        $limit = Protocol::limit('messages_per_minute');
        $window = Protocol::ms('rate_window');

        // The message that must become a minute old before another fits.
        $oldest = MessageId::query()->where('session_id', $session->id)
            ->where('accepted_at', '>', Clock::sql($context->now->subMilliseconds($window)))
            ->orderByDesc('accepted_at')->skip($limit - 1)->first()?->accepted_at;

        if ($oldest !== null) {
            throw Refusal::limitUntil('messages', Clock::millisecondsUntil($context->now, $oldest->addMilliseconds($window)));
        }
    }

    /** Counts for as long as the share exists, whatever sessions the participant has had. */
    private function admitCandidates(Participant $participant, int $count): void
    {
        $remaining = Protocol::limit('candidates_per_participant') - $participant->candidates_used;

        if ($count > $remaining) {
            throw Refusal::limit('candidates', ['remaining' => $remaining]);
        }
        $participant->update(['candidates_used' => $participant->candidates_used + $count]);
    }
}
