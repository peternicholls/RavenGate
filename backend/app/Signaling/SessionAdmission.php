<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;
use App\Signaling\Enums\SessionStatus;
use App\Signaling\Enums\ShareStatus;

/** The only class that starts a session. The principal must be locked. */
class SessionAdmission
{
    public function start(ShareContext $context, Participant $participant): Session
    {
        if ($this->active($context, $participant->principal_id) >= Protocol::limit('sessions_per_principal')) {
            throw Refusal::limit('sessions');
        }
        $position = $context->share->next_position - 1;

        $session = Session::query()->create([
            'participant_id' => $participant->id,
            'principal_id' => $participant->principal_id,
            'status' => SessionStatus::Active,
            'start_position' => $position,
            'last_position' => $position,
            'trimmed_position' => 0,
            'stream_openings' => 0,
            'last_contact_at' => $context->now,
            'present_until' => Presence::keptUntil($context->now),
        ]);
        $context->sessions->push($session);

        return $session;
    }

    /**
     * Leaves out people who have vanished and shares that have expired. Their rows may still say
     * otherwise, because nothing has touched those shares since.
     */
    private function active(ShareContext $context, int $principalId): int
    {
        return Session::query()
            ->join('signal_participants as participant', 'participant.id', '=', 'signal_sessions.participant_id')
            ->join('signal_shares as share', 'share.id', '=', 'participant.share_id')
            ->where('signal_sessions.principal_id', $principalId)
            ->where('signal_sessions.status', SessionStatus::Active->value)
            ->where('signal_sessions.present_until', '>=', Clock::sql($context->now))
            ->where('share.status', ShareStatus::Open->value)
            ->where('share.expires_at', '>', Clock::sql($context->now))
            ->count();
    }
}
