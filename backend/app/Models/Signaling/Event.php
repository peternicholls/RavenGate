<?php

namespace App\Models\Signaling;

/** One redacted operational record. */
class Event extends SignalModel
{
    protected $table = 'signal_events';

    protected function casts(): array
    {
        return [
            'occurred_at' => 'immutable_datetime',
        ];
    }
}
