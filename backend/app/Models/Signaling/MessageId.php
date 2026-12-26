<?php

namespace App\Models\Signaling;

/** An accepted message identifier. Rows are identified by participant and msg_id. */
class MessageId extends SignalModel
{
    protected $table = 'signal_message_ids';

    protected $primaryKey = 'msg_id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'participant_id' => 'integer',
            'session_id' => 'integer',
            'accepted_at' => 'immutable_datetime',
            'result' => 'array',
        ];
    }
}
