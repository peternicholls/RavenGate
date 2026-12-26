<?php

namespace App\Signaling;

use RuntimeException;

/**
 * Keyed hashes for values that must not be stored or logged. The key is kept outside the database.
 * Each kind of value has its own prefix, so equal text in two fields never gives equal hashes.
 */
class ProtectedHash
{
    public function identity(string $issuer, string $subject): string
    {
        return $this->hash('identity', strlen($issuer).':'.$issuer.$subject);
    }

    public function share(string $shareId): string
    {
        return $this->hash('share', strtolower($shareId));
    }

    public function address(string $address): string
    {
        return $this->hash('address', $address);
    }

    public function code(string $shareId, string $code): string
    {
        return $this->hash('code', strtolower($shareId).':'.$code);
    }

    private function hash(string $kind, string $value): string
    {
        $key = (string) config('signaling.hash_key');

        if ($key === '') {
            throw new RuntimeException('SIGNALING_HASH_KEY is not set.');
        }

        return hash_hmac('sha256', $kind.':'.$value, $key);
    }
}
