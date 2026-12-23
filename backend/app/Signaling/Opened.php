<?php

namespace App\Signaling;

use App\Signaling\Enums\OpenStatus;

/** The outcome of asking to receive items, with anything to send first. */
final readonly class Opened
{
    /** @param list<Item> $items */
    public function __construct(
        public OpenStatus $status,
        public ?string $token = null,
        public ?string $claim = null,
        public ?int $sessionId = null,
        public array $items = [],
        public int $cursor = 0,
    ) {}

    /** @param list<Item> $items */
    public function with(int $sessionId, array $items, int $cursor): self
    {
        return new self($this->status, $this->token, $this->claim, $sessionId, $items, $cursor);
    }
}
