<?php

namespace Tests\Feature\Signaling;

class TransportSecurityTest extends SignalingTestCase
{
    private const ENDPOINTS = [['POST', 'messages'], ['GET', 'stream'], ['GET', 'poll'], ['POST', 'leave']];

    public function test_an_unencrypted_request_is_refused(): void
    {
        foreach (self::ENDPOINTS as [$method, $path]) {
            $this->assertRefused($this->plain($method, $path, []), 'insecure_transport');
        }
    }

    public function test_headers_cannot_claim_encryption(): void
    {
        $claims = [
            'HTTP_X_FORWARDED_PROTO' => 'https', 'HTTP_X_FORWARDED_SSL' => 'on', 'HTTP_X_FORWARDED_PORT' => '443',
            'HTTP_FORWARDED' => 'proto=https', 'HTTP_FRONT_END_HTTPS' => 'on', 'HTTP_HTTPS' => 'on',
            'HTTP_X_URL_SCHEME' => 'https',
        ];

        foreach (self::ENDPOINTS as [$method, $path]) {
            $this->assertRefused($this->plain($method, $path, $claims), 'insecure_transport');
        }
    }

    public function test_encryption_is_checked_before_the_principal_and_size(): void
    {
        $response = $this->call('POST', 'http://localhost/signal/messages', [], [], [], [], str_repeat('x', 9000));
        $this->assertRefused($response, 'insecure_transport');
        $this->assertRefused($this->request('POST', '/signal/messages', null, [], str_repeat('x', 8193)), 'oversized');
        $this->assertRefused($this->request('POST', '/signal/messages', null, [], str_repeat('x', 8192)), 'unauthenticated');
    }

    private function plain(string $method, string $path, array $server)
    {
        return $this->call($method, "http://localhost/signal/{$path}", [], [], [], $server + ['HTTP_AUTHORIZATION' => $this->token('ann', 'sender')]);
    }
}
