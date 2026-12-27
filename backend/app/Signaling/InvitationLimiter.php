<?php

namespace App\Signaling;

use App\Identity\Identity;
use Illuminate\Support\Facades\RateLimiter;

/** Bounds invitation previews across arbitrary share IDs before any share-specific rows are created. */
final class InvitationLimiter
{
    public function __construct(private readonly ProtectedHash $hash) {}

    public function admit(Identity $identity, string $address): void
    {
        $keys = [
            'beta:join:user:'.$this->hash->identity($identity->issuer, $identity->subject) => Protocol::limit('previews_per_principal_per_minute'),
            'beta:join:address:'.$this->hash->address($address) => Protocol::limit('previews_per_address_per_minute'),
        ];
        $limited = 0;
        foreach ($keys as $key => $limit) {
            if (RateLimiter::hit($key, 60) > $limit) {
                $limited = max($limited, max(1, RateLimiter::availableIn($key)) * 1000);
            }
        }
        if ($limited > 0) {
            throw Refusal::limitUntil('join_attempts', $limited);
        }
    }
}
