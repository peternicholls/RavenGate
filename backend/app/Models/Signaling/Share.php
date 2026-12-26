<?php

namespace App\Models\Signaling;

use App\Signaling\Enums\ShareStatus;

/** One exchange between a sender and a receiver. */
class Share extends SignalModel
{
    protected $table = 'signal_shares';

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'status' => ShareStatus::class,
            'expires_at' => 'immutable_datetime',
            'next_position' => 'integer',
            'negotiation' => 'integer',
            'negotiation_position' => 'integer',
            'offer_accepted' => 'boolean',
            'answer_accepted' => 'boolean',
            'active_transfer_negotiation' => 'integer',
            'completed_negotiation' => 'integer',
            'sender_confirmed' => 'boolean',
            'receiver_confirmed' => 'boolean',
            'approved_participant_id' => 'integer',
            'locked_at' => 'immutable_datetime',
            'failures_counted_from' => 'immutable_datetime',
        ];
    }
}
