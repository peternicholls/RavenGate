<?php

namespace App\Signaling;

use App\Models\Signaling\Share;
use App\Signaling\Enums\ShareStatus;

/**
 * Decides whether a completion report may be accepted. The service cannot see the direct
 * connection, so confirmation by both peers is needed but is not enough. Phases 003 and 004 must
 * supply the real rule for opening the gate.
 */
class TransferGate
{
    public function open(Share $share): bool
    {
        if ($share->status !== ShareStatus::Open || $share->approved_participant_id === null
            || ! $share->sender_confirmed || ! $share->receiver_confirmed
            || $share->completed_negotiation === $share->negotiation) {
            return false;
        }

        return $share->update(['active_transfer_negotiation' => $share->negotiation]);
    }

    /** Returns true if the report is accepted now, or false if this attempt was already completed. */
    public function complete(Share $share, int $negotiation): bool
    {
        if ($share->completed_negotiation === $negotiation) {
            return false;
        }
        if ($negotiation < $share->negotiation) {
            throw Refusal::conflict('old_negotiation');
        }
        if ($negotiation > $share->negotiation || $share->active_transfer_negotiation !== $share->negotiation) {
            throw Refusal::conflict('not_ready');
        }

        return $share->update([
            'completed_negotiation' => $negotiation, 'active_transfer_negotiation' => null,
            'status' => ShareStatus::Closed, 'code_hash' => bin2hex(random_bytes(32)), 'sas_deadline' => null,
        ]);
    }
}
