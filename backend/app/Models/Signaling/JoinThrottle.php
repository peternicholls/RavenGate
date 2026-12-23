<?php

namespace App\Models\Signaling;

/** The join delay for one share and network address, both stored as protected hashes. */
class JoinThrottle extends SignalModel
{
    protected $table = 'signal_join_throttles';

    protected function casts(): array
    {
        return [
            'consecutive_failures' => 'integer',
            'blocked_until' => 'immutable_datetime',
            'last_attempt_at' => 'immutable_datetime',
        ];
    }
}
