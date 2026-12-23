<?php

namespace App\Signaling;

use Carbon\CarbonImmutable;

/** Starts the waiting loop for a request that holds a connection. */
class HeldRequests
{
    public function __construct(
        private readonly Clock $clock,
        private readonly Delivery $delivery,
        private readonly ConnectionRegistry $registry,
        private readonly ShareTransaction $transaction,
    ) {}

    public function hold(Principal $principal, Opened $opened, CarbonImmutable $endsAt): HeldRequest
    {
        return new HeldRequest($this->clock, $this->delivery, $this->registry, $this->transaction, $principal, $opened, $endsAt);
    }
}
