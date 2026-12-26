<?php

namespace App\Models\Signaling;

/** One verified identity, stored only as a protected hash. */
class SignalPrincipal extends SignalModel
{
    protected $table = 'signal_principals';
}
