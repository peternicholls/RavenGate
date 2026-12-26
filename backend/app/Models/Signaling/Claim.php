<?php

namespace App\Models\Signaling;

/** Keeps a session's place while an older request closes. */
class Claim extends SignalModel
{
    protected $table = 'signal_claims';

    protected $primaryKey = 'session_id';

    public $incrementing = false;

    protected function casts(): array
    {
        return [
            'session_id' => 'integer',
            'expires_at' => 'immutable_datetime',
        ];
    }
}
