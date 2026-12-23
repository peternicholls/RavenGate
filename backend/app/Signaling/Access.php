<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Signaling\Enums\Role;

/** Checks that must pass before a request counts as contact. */
class Access
{
    /** Someone else's share and an unknown share give the same answer. */
    public function member(ShareContext $context): Participant
    {
        $member = $context->member();

        if ($context->share === null || $member === null) {
            throw Refusal::accessDenied();
        }
        if (! $context->isOpen()) {
            throw Refusal::shareEnded();
        }

        return $member;
    }

    /** Connection, comparison and completion messages need an approved receiver. */
    public function approved(ShareContext $context, Participant $member): void
    {
        if ($member->role === Role::Receiver && $context->share->approved_participant_id !== $member->id) {
            throw Refusal::accessDenied();
        }
    }
}
