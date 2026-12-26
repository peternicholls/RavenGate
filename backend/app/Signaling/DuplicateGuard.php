<?php

namespace App\Signaling;

use App\Models\Signaling\MessageId;
use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;

/** The only class that decides whether a msg_id has been used before. The share must be locked. */
class DuplicateGuard
{
    /** The saved result of an accepted message, or null if the identifier is new. */
    public function find(?Participant $participant, string $msgId): ?array
    {
        return $participant === null
            ? null
            : MessageId::query()->where('participant_id', $participant->id)->where('msg_id', $msgId)->first()?->result;
    }

    /** @param array $result must not contain a message body or join code */
    public function remember(ShareContext $context, Participant $participant, string $msgId, ?Session $session, array $result): void
    {
        MessageId::query()->create([
            'participant_id' => $participant->id,
            'msg_id' => $msgId,
            'session_id' => $session?->id,
            'accepted_at' => $context->now,
            'result' => $result,
        ]);
    }
}
