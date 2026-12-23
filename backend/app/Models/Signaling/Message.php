<?php

namespace App\Models\Signaling;

use App\Signaling\Enums\MessageKind;

/** One stored item, readable by one session. Rows are identified by share and position. */
class Message extends SignalModel
{
    protected $table = 'signal_messages';

    protected $primaryKey = 'position';

    public $incrementing = false;

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'previous_position' => 'integer',
            'negotiation' => 'integer',
            'recipient_session_id' => 'integer',
            'kind' => MessageKind::class,
            'accepted_at' => 'immutable_datetime',
        ];
    }
}
