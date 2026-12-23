<?php

namespace App\Signaling;

/** Join codes are shown once and stored only as protected hashes. */
class JoinCode
{
    // Leaves out letters and digits that are easily confused: I, L, O, U.
    private const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

    public function __construct(private readonly ProtectedHash $hash) {}

    /** Ten characters carry 50 random bits. */
    public function generate(): string
    {
        $code = '';
        for ($index = 0; $index < 10; $index++) {
            $code .= self::ALPHABET[random_int(0, 31)];
        }

        return $code;
    }

    /** Ignores case, spaces and dashes, which people add or change when copying a code. */
    public function protect(string $shareId, string $code): string
    {
        return $this->hash->code($shareId, strtoupper(str_replace([' ', '-'], '', $code)));
    }
}
