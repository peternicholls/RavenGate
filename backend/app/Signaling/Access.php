<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Signaling\Enums\Role;
use App\Signaling\Enums\ShareStatus;

/** Checks that must pass before a request counts as contact. */
class Access
{
    /** Someone else's share and an unknown share give the same answer. */
    public function member(ShareContext $context, bool $allowCompleted = false): Participant
    {
        $member = $context->member();

        if ($context->share === null || $member === null) {
            throw Refusal::accessDenied();
        }
        if (! $context->isOpen() && ! ($allowCompleted && $context->share->status === ShareStatus::Closed
            && $context->share->completed_negotiation !== null)) {
            throw Refusal::shareEnded();
        }

        return $member;
    }

    /** Completed shares can deliver their final attestation to the two existing peers. */
    public function delivery(ShareContext $context): Participant
    {
        return $this->member($context, true);
    }

    /** Connection, comparison and completion messages need an approved receiver. */
    public function approved(ShareContext $context, Participant $member): void
    {
        if ($member->role === Role::Receiver && $context->share->approved_participant_id !== $member->id) {
            throw Refusal::accessDenied();
        }
    }
}
