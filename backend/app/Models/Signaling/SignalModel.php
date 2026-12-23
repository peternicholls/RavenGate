<?php

namespace App\Models\Signaling;

use Illuminate\Database\Eloquent\Model;

/**
 * Laravel's default date format drops microseconds, which the limits and timeouts depend on.
 * Dates in query conditions must be passed through Clock::sql() for the same reason.
 */
abstract class SignalModel extends Model
{
    public $timestamps = false;

    protected $guarded = [];

    protected $dateFormat = 'Y-m-d H:i:s.u';
}
