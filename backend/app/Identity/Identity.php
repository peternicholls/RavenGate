<?php

namespace App\Identity;

use Carbon\CarbonImmutable;

final readonly class Identity
{
    public function __construct(
        public string $issuer,
        public string $subject,
        public string $email,
        public string $id,
        public CarbonImmutable $authenticatedAt,
        public CarbonImmutable $expiresAt,
    ) {}
}
