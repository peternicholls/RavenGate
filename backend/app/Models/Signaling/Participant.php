<?php

namespace App\Models\Signaling;

use App\Signaling\Enums\RequestStatus;
use App\Signaling\Enums\Role;

/** A principal's lasting role in a share. */
class Participant extends SignalModel
{
    protected $table = 'signal_participants';

    protected function casts(): array
    {
        return [
            'principal_id' => 'integer',
            'email' => 'encrypted',
            'role' => Role::class,
            'request_status' => RequestStatus::class,
            'candidates_used' => 'integer',
        ];
    }
}
