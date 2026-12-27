<?php

namespace App\Signaling;

use App\Identity\IdentitySession;
use App\Signaling\Enums\Role;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Crypt;
use Throwable;

/** A short-lived share grant is usable only with the login session that issued it. */
final class SessionPrincipalVerifier implements PrincipalVerifier
{
    public function __construct(private readonly Clock $clock) {}

    public function issue(string $share, Role $role, bool $tailnet = false): string
    {
        $identity = IdentitySession::current(request()) ?? throw Refusal::unauthenticated();
        $expires = $identity->expiresAt->min($this->clock->now()->addMinutes(15));

        return 'Bearer '.Crypt::encryptString(json_encode([
            'share' => $share,
            'role' => $role->value,
            'tailnet' => $tailnet,
            'binding' => IdentitySession::binding(request()),
            'identity' => $identity->id,
            'expires' => $expires->timestamp,
        ], JSON_THROW_ON_ERROR));
    }

    public function verify(?string $authorization): Principal
    {
        $identity = IdentitySession::current(request());
        if ($identity === null || ! str_starts_with((string) $authorization, 'Bearer ')
            || strlen((string) $authorization) > 4096) {
            throw Refusal::unauthenticated();
        }

        try {
            $claims = json_decode(Crypt::decryptString(substr($authorization, 7)), true, 8, JSON_THROW_ON_ERROR);
        } catch (Throwable) {
            throw Refusal::unauthenticated();
        }

        $share = Identifier::uuid($claims['share'] ?? null);
        $role = is_string($claims['role'] ?? null) ? Role::tryFrom($claims['role']) : null;
        if ($share === null || $role === null || ! is_string($claims['binding'] ?? null)
            || ! hash_equals(IdentitySession::binding(request()), $claims['binding'])
            || ! is_string($claims['identity'] ?? null) || ! hash_equals($identity->id, $claims['identity'])
            || ! is_int($claims['expires'] ?? null) || $claims['expires'] <= $this->clock->now()->timestamp
            || $claims['expires'] > $identity->expiresAt->timestamp) {
            throw Refusal::unauthenticated();
        }

        return new Principal($identity->issuer, $identity->subject,
            CarbonImmutable::createFromTimestampUTC($claims['expires']), $identity->authenticatedAt,
            $share, $role, $identity->email, ($claims['tailnet'] ?? false) === true);
    }
}
