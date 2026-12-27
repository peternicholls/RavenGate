<?php

namespace App\Http\Controllers\Identity;

use App\Identity\IdentitySession;
use App\Identity\OidcClient;
use App\Identity\OidcFailure;
use App\Signaling\EventLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Throwable;

final class IdentityController
{
    public function __construct(private readonly OidcClient $oidc, private readonly EventLogger $events) {}

    public function session(Request $request): JsonResponse
    {
        $identity = IdentitySession::current($request);
        $available = $this->oidc->available();

        return response()->json([
            'user' => $identity ? ['id' => $identity->id, 'email' => $identity->email, 'expiresAt' => $identity->expiresAt->timestamp * 1000] : null,
            'csrf' => $request->session()->token(),
            'providers' => $available ? array_values(array_filter(['email', 'apple', 'google'], $this->oidc->supports(...))) : [],
            'registration' => $this->oidc->supports('register') && (bool) config('identity.registration'),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function login(Request $request, string $provider): RedirectResponse
    {
        if (! in_array($provider, ['email', 'register', 'apple', 'google'], true)
            || ($provider === 'register' && ! config('identity.registration'))) {
            return $this->failure('unavailable');
        }
        $state = $this->random();
        $nonce = $this->random();
        $verifier = $this->random();
        $challenge = $this->base64Url(hash('sha256', $verifier, true));
        try {
            $url = $this->oidc->authorizationUrl($provider, $state, $nonce, $challenge);
        } catch (Throwable) {
            return $this->failure('unavailable');
        }

        $request->session()->put('raven.oidc', [
            'state' => $state, 'nonce' => $nonce, 'verifier' => $verifier, 'started' => time(),
        ]);

        return redirect()->away($url)->header('Cache-Control', 'no-store');
    }

    public function callback(Request $request): RedirectResponse
    {
        // Consume the transaction even when the callback is invalid.
        $transaction = $request->session()->pull('raven.oidc');
        $state = $request->query('state');
        $code = $request->query('code');
        if (! is_array($transaction) || ! is_string($state) || ! is_string($code)
            || $code === '' || strlen($code) > 4096 || ! is_string($transaction['state'] ?? null)
            || ! hash_equals($transaction['state'], $state)
            || ! is_int($transaction['started'] ?? null) || time() - $transaction['started'] > 600
            || $transaction['started'] > time() + 60
            || ! is_string($transaction['nonce'] ?? null) || ! is_string($transaction['verifier'] ?? null)) {
            return $this->failure($request->query('error') === 'access_denied' ? 'denied' : 'failed');
        }

        try {
            $identity = $this->oidc->exchange($code, $transaction['verifier'], $transaction['nonce'], $transaction['started']);
            IdentitySession::establish($request, $identity);
        } catch (OidcFailure $failure) {
            return $this->failure($failure->reason);
        } catch (Throwable) {
            return $this->failure('failed');
        }

        $this->audit('signed_in');

        return redirect('/app')->header('Cache-Control', 'no-store');
    }

    public function logout(Request $request): Response
    {
        $authenticated = IdentitySession::current($request) !== null;
        IdentitySession::logout($request);
        if ($authenticated) {
            $this->audit('signed_out');
        }

        return response()->noContent()->header('Cache-Control', 'no-store');
    }

    private function failure(string $reason): RedirectResponse
    {
        $reason = in_array($reason, ['unavailable', 'denied', 'unverified', 'failed'], true) ? $reason : 'failed';

        $this->audit('sign_in_refused', $reason);

        return redirect('/login?error='.$reason)->header('Cache-Control', 'no-store');
    }

    /** Record outcomes only. An unavailable log must never prevent a sign-out. */
    private function audit(string $event, ?string $reason = null): void
    {
        try {
            $this->events->record($event, $reason, null, null);
        } catch (Throwable $error) {
            $this->events->exception($error);
        }
    }

    private function random(): string
    {
        return $this->base64Url(random_bytes(32));
    }

    private function base64Url(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }
}
