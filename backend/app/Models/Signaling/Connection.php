<?php

namespace App\Models\Signaling;

use App\Signaling\Enums\ConnectionMethod;
use App\Signaling\Enums\ConnectionStatus;

/** One held request, including one that is still closing. */
class Connection extends SignalModel
{
    protected $table = 'signal_connections';

    protected $primaryKey = 'token';

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'session_id' => 'integer',
            'method' => ConnectionMethod::class,
            'status' => ConnectionStatus::class,
            'expires_at' => 'immutable_datetime',
        ];
    }
}
