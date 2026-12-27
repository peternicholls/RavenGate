<?php

namespace App\Identity;

use Carbon\CarbonImmutable;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Confidential OIDC client using authorization code, S256 PKCE and signed ID tokens.
 * Discovery and key endpoints are restricted to the configured issuer origin.
 */
final class OidcClient
{
    public function available(): bool
    {
        return is_string(config('identity.client_id')) && config('identity.client_id') !== ''
            && is_string(config('identity.client_secret')) && config('identity.client_secret') !== ''
            && $this->trustedUrl((string) config('identity.issuer'))
            && $this->trustedUrl((string) config('identity.redirect_uri'))
            && in_array(config('identity.mode'), ['auth0', 'keycloak'], true);
    }

    public function supports(string $provider): bool
    {
        if (! $this->available()) {
            return false;
        }

        return match ($provider) {
            'email', 'register' => config('identity.mode') === 'keycloak'
                || (is_string(config('identity.email_connection')) && config('identity.email_connection') !== ''),
            'apple', 'google' => is_string(config('identity.'.$provider.'_connection'))
                && config('identity.'.$provider.'_connection') !== '',
            default => false,
        };
    }

    public function authorizationUrl(string $provider, string $state, string $nonce, string $challenge): string
    {
        if (! $this->supports($provider)) {
            throw new OidcFailure('unavailable');
        }
        $metadata = $this->metadata();
        $params = [
            'response_type' => 'code', 'client_id' => config('identity.client_id'),
            'redirect_uri' => config('identity.redirect_uri'), 'scope' => 'openid email',
            'state' => $state, 'nonce' => $nonce, 'code_challenge' => $challenge,
            'code_challenge_method' => 'S256', 'max_age' => '0',
        ];
        if (config('identity.mode') === 'auth0') {
            if ($provider === 'email' || $provider === 'register') {
                $params['connection'] = config('identity.email_connection');
            } else {
                $params['connection'] = config('identity.'.$provider.'_connection');
            }
            if ($provider === 'register') {
                $params['screen_hint'] = 'signup';
            }
        } elseif ($provider === 'apple' || $provider === 'google') {
            $params['kc_idp_hint'] = config('identity.'.$provider.'_connection');
        }
        $endpoint = $metadata['authorization_endpoint'];
        if ($provider === 'register' && config('identity.mode') === 'keycloak') {
            // Keycloak's registration form is a sibling of the OIDC authorization endpoint.
            if (! str_ends_with($endpoint, '/auth')) {
                throw new OidcFailure;
            }
            $endpoint = substr($endpoint, 0, -strlen('/auth')).'/registrations';
        }

        return $endpoint.'?'.http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    }

    public function exchange(string $code, string $verifier, string $nonce, int $started): Identity
    {
        $metadata = $this->metadata();
        try {
            $response = $this->http()->withBasicAuth((string) config('identity.client_id'), (string) config('identity.client_secret'))
                ->asForm()->post($metadata['token_endpoint'], [
                    'grant_type' => 'authorization_code', 'code' => $code,
                    'redirect_uri' => config('identity.redirect_uri'), 'code_verifier' => $verifier,
                ]);
            if (! $response->successful() || ! is_string($token = $response->json('id_token'))) {
                throw new OidcFailure;
            }
            $keys = $this->http()->get($metadata['jwks_uri']);
            if (! $keys->successful() || ! is_array($keys->json('keys'))) {
                throw new OidcFailure;
            }

            return $this->verify($token, $keys->json('keys'), $nonce, $started);
        } catch (OidcFailure $failure) {
            throw $failure;
        } catch (Throwable) {
            throw new OidcFailure;
        }
    }

    /** Verify only RS256 signatures using the issuer's published RSA signing key. */
    public function verify(string $token, array $keys, string $nonce, int $started): Identity
    {
        if (strlen($token) > 32768 || count($parts = explode('.', $token)) !== 3) {
            throw new OidcFailure;
        }
        $header = json_decode($this->decode($parts[0]), true);
        $claims = json_decode($this->decode($parts[1]), true);
        if (! is_array($header) || ! is_array($claims) || ($header['alg'] ?? null) !== 'RS256'
            || ! is_string($header['kid'] ?? null) || $header['kid'] === '' || isset($header['crit'])) {
            throw new OidcFailure;
        }
        $matching = array_values(array_filter($keys, static fn ($key): bool => is_array($key)
            && ($key['kid'] ?? null) === $header['kid'] && ($key['kty'] ?? null) === 'RSA'
            && (! isset($key['use']) || $key['use'] === 'sig')
            && (! isset($key['alg']) || $key['alg'] === 'RS256')
            && (! isset($key['key_ops']) || (is_array($key['key_ops']) && in_array('verify', $key['key_ops'], true)))));
        if (count($matching) !== 1 || ! is_string($matching[0]['n'] ?? null) || ! is_string($matching[0]['e'] ?? null)) {
            throw new OidcFailure;
        }
        $public = $this->rsaPublicKey($matching[0]['n'], $matching[0]['e']);
        $details = openssl_pkey_get_details($public);
        if (! is_array($details) || ($details['bits'] ?? 0) < 2048
            || openssl_verify($parts[0].'.'.$parts[1], $this->decode($parts[2]), $public, OPENSSL_ALGO_SHA256) !== 1) {
            throw new OidcFailure;
        }

        $client = (string) config('identity.client_id');
        $audiences = is_array($claims['aud'] ?? null) ? $claims['aud'] : [$claims['aud'] ?? null];
        $now = time();
        if (($claims['iss'] ?? null) !== config('identity.issuer') || ! in_array($client, $audiences, true)
            || (count($audiences) > 1 && ($claims['azp'] ?? null) !== $client)
            || (isset($claims['azp']) && $claims['azp'] !== $client)
            || ! is_string($claims['nonce'] ?? null) || ! hash_equals($nonce, $claims['nonce'])
            || ! is_int($claims['exp'] ?? null) || $claims['exp'] <= $now
            || ! is_int($claims['iat'] ?? null) || $claims['iat'] > $now + 60
            || (isset($claims['nbf']) && (! is_int($claims['nbf']) || $claims['nbf'] > $now + 60))
            || ! is_int($claims['auth_time'] ?? null) || $claims['auth_time'] < $started - 60
            || $claims['auth_time'] > $now + 60
            || ! is_string($claims['sub'] ?? null) || $claims['sub'] === '' || strlen($claims['sub']) > 255
            || ! is_string($claims['email'] ?? null) || strlen($claims['email']) > 254
            || filter_var($claims['email'], FILTER_VALIDATE_EMAIL) === false) {
            throw new OidcFailure;
        }
        if (($claims['email_verified'] ?? null) !== true) {
            throw new OidcFailure('unverified');
        }
        $email = strtolower($claims['email']);
        if (! IdentitySession::allowed($email)) {
            throw new OidcFailure('denied');
        }
        $auth = CarbonImmutable::createFromTimestampUTC($claims['auth_time']);

        return new Identity(
            $claims['iss'], $claims['sub'], $email, IdentitySession::id($claims['iss'], $claims['sub']),
            $auth, $auth->addSeconds((int) config('identity.session_seconds')),
        );
    }

    private function metadata(): array
    {
        if (! $this->available()) {
            throw new OidcFailure('unavailable');
        }
        $issuer = (string) config('identity.issuer');
        try {
            $response = $this->http()->get(rtrim($issuer, '/').'/.well-known/openid-configuration');
            $metadata = $response->json();
            if (! $response->successful() || ! is_array($metadata) || ($metadata['issuer'] ?? null) !== $issuer) {
                throw new OidcFailure('unavailable');
            }
            foreach (['authorization_endpoint', 'token_endpoint', 'jwks_uri'] as $field) {
                $endpoint = $metadata[$field] ?? null;
                if (! is_string($endpoint) || ! $this->trustedUrl($endpoint) || $this->origin($endpoint) !== $this->origin($issuer)) {
                    throw new OidcFailure('unavailable');
                }
            }

            return $metadata;
        } catch (Throwable) {
            throw new OidcFailure('unavailable');
        }
    }

    private function http(): PendingRequest
    {
        return Http::acceptJson()->connectTimeout(5)->timeout(10)->withoutRedirecting();
    }

    private function trustedUrl(string $url): bool
    {
        $parts = parse_url($url);
        if (! is_array($parts) || ! isset($parts['scheme'], $parts['host']) || isset($parts['user']) || isset($parts['pass'])
            || isset($parts['fragment']) || isset($parts['query'])) {
            return false;
        }
        if ($parts['scheme'] === 'https') {
            return true;
        }

        return $parts['scheme'] === 'http' && config('identity.local_http')
            && app()->environment(['local', 'testing', 'acceptance'])
            && in_array($parts['host'], ['localhost', '127.0.0.1', '[::1]'], true);
    }

    private function origin(string $url): string
    {
        $parts = parse_url($url);

        return strtolower($parts['scheme'].'://'.$parts['host']).':'.($parts['port'] ?? ($parts['scheme'] === 'https' ? 443 : 80));
    }

    private function decode(string $value): string
    {
        if ($value === '' || preg_match('/^[A-Za-z0-9_-]+$/D', $value) !== 1) {
            throw new OidcFailure;
        }
        $decoded = base64_decode(strtr($value, '-_', '+/'), true);
        if ($decoded === false || rtrim(strtr(base64_encode($decoded), '+/', '-_'), '=') !== $value) {
            throw new OidcFailure;
        }

        return $decoded;
    }

    /** Convert a public RSA JWK to the SubjectPublicKeyInfo format understood by OpenSSL. */
    private function rsaPublicKey(string $modulus, string $exponent): \OpenSSLAsymmetricKey
    {
        $n = $this->decode($modulus);
        $e = $this->decode($exponent);
        if (strlen($n) < 256 || strlen($n) > 1024 || strlen($e) > 8) {
            throw new OidcFailure;
        }
        $integer = fn (string $bytes): string => $this->der(0x02, (ord($bytes[0]) & 0x80 ? "\x00" : '').$bytes);
        $rsa = $this->der(0x30, $integer($n).$integer($e));
        // rsaEncryption OID with NULL parameters.
        $algorithm = hex2bin('300d06092a864886f70d0101010500');
        $spki = $this->der(0x30, $algorithm.$this->der(0x03, "\x00".$rsa));
        $pem = "-----BEGIN PUBLIC KEY-----\n".chunk_split(base64_encode($spki), 64, "\n")."-----END PUBLIC KEY-----\n";
        $key = openssl_pkey_get_public($pem);
        if (! $key instanceof \OpenSSLAsymmetricKey) {
            throw new OidcFailure;
        }

        return $key;
    }

    private function der(int $tag, string $value): string
    {
        $length = strlen($value);
        if ($length < 128) {
            return chr($tag).chr($length).$value;
        }
        $encoded = ltrim(pack('N', $length), "\x00");

        return chr($tag).chr(0x80 | strlen($encoded)).$encoded.$value;
    }
}
