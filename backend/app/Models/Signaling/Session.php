<?php

namespace App\Models\Signaling;

use App\Signaling\Enums\ConnectionMethod;
use App\Signaling\Enums\EndReason;
use App\Signaling\Enums\SessionStatus;

/** One period of presence. */
class Session extends SignalModel
{
    protected $table = 'signal_sessions';

    protected function casts(): array
    {
        return [
            'participant_id' => 'integer',
            'principal_id' => 'integer',
            'status' => SessionStatus::class,
            'end_reason' => EndReason::class,
            'start_position' => 'integer',
            'last_position' => 'integer',
            'sent_position' => 'integer',
            'applied_position' => 'integer',
            'negotiation_used' => 'integer',
            'trimmed_position' => 'integer',
            'last_contact_at' => 'immutable_datetime',
            'present_until' => 'immutable_datetime',
            'direct_negotiation' => 'integer',
            'opening_window_at' => 'immutable_datetime',
            'stream_openings' => 'integer',
            'last_method' => ConnectionMethod::class,
        ];
    }
}
