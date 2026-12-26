<?php

namespace App\Signaling;

final class Identifier
{
    /** Returns a UUIDv4 in lower case, or null if the value is not one. */
    public static function uuid(mixed $value): ?string
    {
        return is_string($value) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/Di', $value) === 1
            ? strtolower($value)
            : null;
    }
}
