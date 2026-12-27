<?php

namespace App\Identity;

use Carbon\CarbonImmutable;
use Illuminate\Http\Request;

final class IdentitySession
{
    private const KEY = 'raven.identity';

    public static function allowed(string $email): bool
    {
        return filter_var($email, FILTER_VALIDATE_EMAIL) !== false
            && in_array(strtolower($email), config('identity.allowed_emails', []), true);
    }

    public static function id(string $issuer, string $subject): string
    {
        return hash('sha256', $issuer."\0".$subject);
    }

    public static function current(Request $request): ?Identity
    {
        if (! $request->hasSession()) {
            return null;
        }
        $data = $request->session()->get(self::KEY);
        if ($data === null) {
            return null;
        }
        if (! is_array($data) || ! is_string($data['issuer'] ?? null)
            || ! is_string($data['subject'] ?? null) || ! is_string($data['email'] ?? null)
            || ! is_int($data['authenticated_at'] ?? null) || ! is_int($data['expires_at'] ?? null)
            || $data['issuer'] !== config('identity.issuer') || $data['subject'] === ''
            || ! self::allowed($data['email']) || $data['expires_at'] <= time()
            || $data['authenticated_at'] > time() + 60
            || $data['expires_at'] > $data['authenticated_at'] + (int) config('identity.session_seconds')) {
            // Remove stale claims when the session is next persisted.
            $request->session()->forget(self::KEY);

            return null;
        }

        return new Identity(
            $data['issuer'], $data['subject'], $data['email'], self::id($data['issuer'], $data['subject']),
            CarbonImmutable::createFromTimestampUTC($data['authenticated_at']),
            CarbonImmutable::createFromTimestampUTC($data['expires_at']),
        );
    }

    public static function establish(Request $request, Identity $identity): void
    {
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $request->session()->put(self::KEY, [
            'issuer' => $identity->issuer, 'subject' => $identity->subject, 'email' => $identity->email,
            'authenticated_at' => $identity->authenticatedAt->timestamp,
            'expires_at' => $identity->expiresAt->timestamp,
        ]);
    }

    public static function binding(Request $request): string
    {
        return hash('sha256', $request->session()->getId());
    }

    public static function logout(Request $request): void
    {
        $request->session()->invalidate();
        $request->session()->regenerateToken();
    }
}
