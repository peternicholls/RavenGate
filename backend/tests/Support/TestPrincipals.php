<?php

namespace Tests\Support;

/**
 * Signs test principals. Playwright and the load script use the same format.
 */
class TestPrincipals
{
    public static function token(array $claims, ?string $key = null): string
    {
        $body = self::encode((string) json_encode($claims));
        $signature = hash_hmac('sha256', $body, $key ?? (string) config('signaling.test_principals.key'), true);

        return 'Bearer '.$body.'.'.self::encode($signature);
    }

    public static function claims(string $subject, string $shareId, string $role, int $nowMs, array $changes = []): array
    {
        return array_merge([
            'issuer' => 'https://issuer.test',
            'subject' => $subject,
            'session_expiry' => $nowMs + 3_600_000,
            'authenticated_at' => $nowMs - 1_000,
            'share_id' => $shareId,
            'role' => $role,
        ], $changes);
    }

    private static function encode(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }
}
