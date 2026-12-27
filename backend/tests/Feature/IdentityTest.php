<?php

namespace Tests\Feature;

use App\Identity\OidcClient;
use App\Identity\OidcFailure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use OpenSSLAsymmetricKey;
use Tests\TestCase;

class IdentityTest extends TestCase
{
    use RefreshDatabase;

    private OpenSSLAsymmetricKey $key;

    private array $jwk;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'identity.issuer' => 'https://issuer.example/',
            'identity.client_id' => 'test-client',
            'identity.client_secret' => 'synthetic-secret',
            'identity.redirect_uri' => 'https://app.example/auth/callback',
            'identity.mode' => 'auth0',
            'identity.allowed_emails' => ['tester@example.test'],
            'identity.registration' => true,
        ]);
        $this->key = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_RSA, 'private_key_bits' => 2048]);
        $details = openssl_pkey_get_details($this->key);
        $this->jwk = [
            'kid' => 'test-key', 'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig',
            'n' => $this->b64($details['rsa']['n']), 'e' => $this->b64($details['rsa']['e']),
        ];
    }

    public function test_signed_claims_are_verified_and_bound_to_the_client_and_nonce(): void
    {
        $client = app(OidcClient::class);
        $identity = $client->verify($this->token(), [$this->jwk], 'nonce', time());
        $this->assertSame('tester@example.test', $identity->email);
        $this->assertSame('subject-1', $identity->subject);
        $this->assertSame(64, strlen($identity->id));

        foreach ([
            ['iss' => 'https://evil.example/'], ['aud' => 'another-client'],
            ['aud' => ['test-client', 'another-client']], ['azp' => 'another-client'],
            ['nonce' => 'wrong'], ['exp' => time() - 1], ['iat' => time() + 3600],
            ['auth_time' => time() - 3600], ['email_verified' => false],
            ['email' => 'other@example.test'], ['sub' => ''],
        ] as $claims) {
            try {
                $client->verify($this->token($claims), [$this->jwk], 'nonce', time());
                $this->fail('Invalid token was accepted: '.json_encode(array_keys($claims)));
            } catch (OidcFailure) {
                $this->assertTrue(true);
            }
        }
    }

    public function test_signature_algorithm_and_key_selection_fail_closed(): void
    {
        $client = app(OidcClient::class);
        foreach ([
            [$this->token([], ['alg' => 'HS256']), [$this->jwk]],
            [$this->token([], ['kid' => 'unknown']), [$this->jwk]],
            [$this->token(), [$this->jwk, $this->jwk]],
            [$this->token([], [], true), [$this->jwk]],
            [$this->token(), [array_merge($this->jwk, ['use' => 'enc'])]],
        ] as [$token, $keys]) {
            try {
                $client->verify($token, $keys, 'nonce', time());
                $this->fail('Invalid signature or key was accepted.');
            } catch (OidcFailure) {
                $this->assertTrue(true);
            }
        }
    }

    public function test_code_flow_establishes_session_and_logout_revokes_it(): void
    {
        $token = '';
        Http::fake(function ($request) use (&$token) {
            return match ($request->url()) {
                'https://issuer.example/.well-known/openid-configuration' => Http::response($this->metadata()),
                'https://issuer.example/oauth/token' => Http::response(['id_token' => $token]),
                'https://issuer.example/jwks' => Http::response(['keys' => [$this->jwk]]),
                default => Http::response([], 404),
            };
        });
        $this->getJson('/api/session')->assertOk()->assertJson(['user' => null, 'registration' => true]);
        $response = $this->get('/auth/login/register')->assertRedirect();
        $location = $response->headers->get('Location');
        parse_str(parse_url($location, PHP_URL_QUERY), $query);
        $this->assertSame('S256', $query['code_challenge_method']);
        $this->assertSame('signup', $query['screen_hint']);
        $this->assertSame('Username-Password-Authentication', $query['connection']);
        $this->assertSame('0', $query['max_age']);
        $token = $this->token(['nonce' => $query['nonce']]);
        $this->get('/auth/callback?'.http_build_query(['state' => $query['state'], 'code' => 'one-use-code']))
            ->assertRedirect('/app');
        $this->getJson('/api/session')->assertJsonPath('user.email', 'tester@example.test')
            ->assertJsonPath('user.expiresAt', fn ($expires) => is_int($expires) && $expires > time() * 1000);
        Http::assertSent(fn ($request) => $request->url() === 'https://issuer.example/oauth/token'
            && $request['code_verifier'] !== '' && $request['grant_type'] === 'authorization_code');
        $this->postJson('/api/logout')->assertNoContent();
        $this->getJson('/api/session')->assertJsonPath('user', null);
        $this->get('/auth/callback?'.http_build_query(['state' => $query['state'], 'code' => 'one-use-code']))
            ->assertRedirect('/login?error=failed');
        $events = DB::table('signal_events')->orderBy('id')->get(['event', 'reason', 'method', 'share_hash']);
        $this->assertSame(['signed_in', 'signed_out', 'sign_in_refused'], $events->pluck('event')->all());
        $this->assertSame([null, null, 'failed'], $events->pluck('reason')->all());
        foreach ($events as $event) {
            $this->assertNull($event->share_hash);
            $this->assertNull($event->method);
        }
    }

    public function test_state_mismatch_is_consumed_and_untrusted_discovery_is_rejected(): void
    {
        $metadata = $this->metadata();
        Http::fake(function () use (&$metadata) {
            return Http::response($metadata);
        });
        $response = $this->get('/auth/login/google')->assertRedirect();
        parse_str(parse_url($response->headers->get('Location'), PHP_URL_QUERY), $query);
        $this->assertSame('google-oauth2', $query['connection']);
        $this->get('/auth/callback?state=wrong&code=code')->assertRedirect('/login?error=failed');
        $this->get('/auth/callback?'.http_build_query(['state' => $query['state'], 'code' => 'code']))
            ->assertRedirect('/login?error=failed');
        $metadata['token_endpoint'] = 'https://evil.example/token';
        $this->get('/auth/login/email')->assertRedirect('/login?error=unavailable');
    }

    public function test_allowlist_removal_revokes_existing_session(): void
    {
        $now = time();
        $this->withSession(['raven.identity' => [
            'issuer' => 'https://issuer.example/', 'subject' => 'subject-1', 'email' => 'tester@example.test',
            'authenticated_at' => $now, 'expires_at' => $now + 1000,
        ]])->getJson('/api/session')->assertJsonPath('user.email', 'tester@example.test');
        config(['identity.allowed_emails' => []]);
        $this->getJson('/api/session')->assertJsonPath('user', null)->assertSessionMissing('raven.identity');
        $this->getJson('/api/session')->assertJsonPath('user', null)->assertSessionMissing('raven.identity');
    }

    public function test_sign_in_limit_gives_a_safe_route_back_and_preserves_retry_after(): void
    {
        Http::fake(['https://issuer.example/.well-known/openid-configuration' => Http::response($this->metadata())]);
        for ($request = 0; $request < 30; $request++) {
            $this->get('/auth/login/email')->assertRedirect();
        }
        $this->get('/auth/login/email?state=private-trial-state')
            ->assertStatus(429)->assertHeader('Retry-After')
            ->assertSee('Wait a minute')->assertSee('Return to sign in')
            ->assertDontSee('private-trial-state')->assertDontSee('synthetic-secret');
    }

    public function test_expired_session_and_disabled_registration_are_rejected(): void
    {
        $this->withSession(['raven.identity' => [
            'issuer' => 'https://issuer.example/', 'subject' => 'subject-1', 'email' => 'tester@example.test',
            'authenticated_at' => time() - 1000, 'expires_at' => time() - 1,
        ]])->getJson('/api/session')->assertJsonPath('user', null)->assertSessionMissing('raven.identity');
        config(['identity.registration' => false]);
        $this->get('/auth/login/register')->assertRedirect('/login?error=unavailable');
    }

    private function metadata(): array
    {
        return [
            'issuer' => 'https://issuer.example/', 'authorization_endpoint' => 'https://issuer.example/authorize',
            'token_endpoint' => 'https://issuer.example/oauth/token', 'jwks_uri' => 'https://issuer.example/jwks',
        ];
    }

    private function token(array $claims = [], array $header = [], bool $corrupt = false): string
    {
        $header = array_merge(['alg' => 'RS256', 'kid' => 'test-key', 'typ' => 'JWT'], $header);
        $claims = array_merge([
            'iss' => 'https://issuer.example/', 'aud' => 'test-client', 'sub' => 'subject-1',
            'nonce' => 'nonce', 'email' => 'tester@example.test', 'email_verified' => true,
            'iat' => time(), 'exp' => time() + 3600, 'auth_time' => time(),
        ], $claims);
        $body = $this->b64(json_encode($header)).'.'.$this->b64(json_encode($claims));
        openssl_sign($body, $signature, $this->key, OPENSSL_ALGO_SHA256);
        if ($corrupt) {
            $signature[0] = chr(ord($signature[0]) ^ 1);
        }

        return $body.'.'.$this->b64($signature);
    }

    private function b64(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }
}
