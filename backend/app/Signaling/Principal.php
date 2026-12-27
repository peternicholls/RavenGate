<?php

namespace App\Signaling;

use App\Signaling\Enums\Role;
use Carbon\CarbonImmutable;

/**
 * A verified identity and the one share and role it may use. Phase 003 supplies the same fields
 * from real sign-in.
 */
final readonly class Principal
{
    public function __construct(
        public string $issuer,
        public string $subject,
        public CarbonImmutable $sessionExpiry,
        public CarbonImmutable $authenticatedAt,
        public string $shareId,
        public Role $role,
        public ?string $email = null,
        public bool $tailnet = false,
    ) {}

    public function hasExpired(CarbonImmutable $now): bool
    {
        return $now >= $this->sessionExpiry;
    }
}
