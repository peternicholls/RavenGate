<?php

namespace App\Signaling;

use App\Signaling\Enums\Role;
use Carbon\CarbonImmutable;

/**
 * Accepts identities signed with a key made for one test environment. The format is
 * "Bearer <base64url JSON>.<base64url HMAC-SHA256 of the first part>", with times in milliseconds.
 */
class TestPrincipalVerifier implements PrincipalVerifier
{
    public function __construct(private readonly Clock $clock, private readonly string $key) {}

    public function verify(?string $authorization): Principal
    {
        if ($this->key === '' || preg_match('/^Bearer ([\w-]{1,2048})\.([\w-]{43})$/D', (string) $authorization, $parts) !== 1) {
            throw Refusal::unauthenticated();
        }

        $signature = rtrim(strtr(base64_encode(hash_hmac('sha256', $parts[1], $this->key, true)), '+/', '-_'), '=');
        if (! hash_equals($signature, $parts[2])) {
            throw Refusal::unauthenticated();
        }

        $claims = json_decode((string) base64_decode(strtr($parts[1], '-_', '+/'), true), true);
        $principal = is_array($claims) ? $this->principal($claims) : null;

        if ($principal === null || $principal->hasExpired($this->clock->now())) {
            throw Refusal::unauthenticated();
        }

        return $principal;
    }

    private function principal(array $claims): ?Principal
    {
        $issuer = $claims['issuer'] ?? null;
        $subject = $claims['subject'] ?? null;
        $expiry = $claims['session_expiry'] ?? null;
        $authenticated = $claims['authenticated_at'] ?? null;
        $share = Identifier::uuid($claims['share_id'] ?? null);
        $role = is_string($claims['role'] ?? null) ? Role::tryFrom($claims['role']) : null;

        if (! is_string($issuer) || $issuer === '' || ! is_string($subject) || $subject === ''
            || ! is_int($expiry) || ! is_int($authenticated) || $share === null || $role === null) {
            return null;
        }

        return new Principal(
            $issuer,
            $subject,
            CarbonImmutable::createFromTimestampMsUTC($expiry),
            CarbonImmutable::createFromTimestampMsUTC($authenticated),
            $share,
            $role,
        );
    }
}
