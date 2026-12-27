<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;
use App\Signaling\Enums\RequestStatus;
use App\Signaling\Enums\Role;

/** Produces the items that begin, resynchronise and close a session. */
class SessionState
{
    public function __construct(private readonly Journal $journal) {}

    /** @param 'state'|'resync' $type */
    public function item(ShareContext $context, Participant $participant, string $type, int $position): Item
    {
        return Item::control([
            'type' => $type,
            'position' => $position,
            'state' => $this->describe($context, $participant),
        ], $position);
    }

    private function describe(ShareContext $context, Participant $participant): array
    {
        $share = $context->share;
        $approved = $context->approved();
        $isSender = $participant->role === Role::Sender;

        $state = [
            'share_status' => $share->status->value,
            'role' => $participant->role->value,
            'own_status' => $isSender ? 'active' : $participant->request_status->value,
            'peer_present' => $context->session($isSender ? $approved : $context->sender()) !== null,
            // A receiver sees only its own request.
            'approved_request_id' => $isSender || $approved?->id === $participant->id ? $approved?->request_id : null,
            'negotiation' => $share->negotiation,
            'setup_complete' => $share->sender_confirmed && $share->receiver_confirmed,
        ];

        return $isSender ? $state + [
            'pending_request_ids' => $context->participants->where('request_status', RequestStatus::Pending)->pluck('request_id')->values()->all(),
            'locked' => $share->locked_at !== null,
        ] : $state;
    }

    /**
     * What an ended session may still receive: its own unread rejection, then the reason it ended.
     *
     * @return list<Item>
     */
    public function ending(ShareContext $context, Session $session, int $position): array
    {
        $finalType = $context->isOpen() ? 'share_rejected' : ($context->share?->completed_negotiation !== null ? 'transfer_complete' : null);
        $rejected = $finalType !== null
            ? array_values(array_filter(
                $this->journal->after($session, $position, $context->now),
                fn (Item $item) => json_decode($item->body)->type === $finalType,
            ))
            : [];

        foreach ($rejected as $item) {
            $this->journal->markSent($session, $item->position);
        }

        return [...$rejected, Item::control(['type' => 'session_ended', 'reason' => $session->end_reason->value])];
    }

    /** The participant's most recent ended session. */
    public function lastEnded(Participant $participant): ?Session
    {
        return Session::query()->where('participant_id', $participant->id)->orderByDesc('id')->lockForUpdate()->first();
    }
}
