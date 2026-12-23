<?php

namespace App\Models\Signaling;

/** One join attempt, kept for the hourly counts. */
class JoinAttempt extends SignalModel
{
    protected $table = 'signal_join_attempts';

    protected function casts(): array
    {
        return [
            'attempted_at' => 'immutable_datetime',
            'failed' => 'boolean',
        ];
    }
}
