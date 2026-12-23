<?php

namespace App\Models\Signaling;

/** The single row locked while connection places are counted or changed. */
class CapacityLock extends SignalModel
{
    protected $table = 'signal_capacity';
}
