<?php

namespace Tests\Feature\Signaling;

use App\Signaling\ConfigurationCheck;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Support\TestPrincipals;

class PrincipalTest extends SignalingTestCase
{
    /** @return array<string, array{callable}> */
    public static function unusablePrincipals(): array
    {
        $claims = fn (self $test, array $changes = []) => TestPrincipals::claims('ann', $test->share, 'sender', $test->nowMs(), $changes);

        return [
            'missing' => [fn () => null],
            'empty' => [fn () => ''],
            'another scheme' => [fn () => 'Basic YW5uOnB3'],
            'not a token' => [fn () => 'Bearer nonsense'],
            'wrong signature' => [fn ($test) => TestPrincipals::token($claims($test), 'another-key')],
            'unsigned' => [fn ($test) => explode('.', TestPrincipals::token($claims($test)))[0].'.'],
            'expired' => [fn ($test) => TestPrincipals::token($claims($test, ['session_expiry' => $test->nowMs()]))],
            'wrong type' => [fn ($test) => TestPrincipals::token($claims($test, ['session_expiry' => 'tomorrow']))],
            'unknown role' => [fn ($test) => TestPrincipals::token($claims($test, ['role' => 'admin']))],
            'bad share' => [fn ($test) => TestPrincipals::token($claims($test, ['share_id' => 'share']))],
            'no subject' => [fn ($test) => TestPrincipals::token($claims($test, ['subject' => '']))],
        ];
    }

    #[DataProvider('unusablePrincipals')]
    public function test_an_unusable_principal_is_refused_everywhere(callable $token): void
    {
        foreach ([['POST', 'messages'], ['GET', 'stream'], ['GET', 'poll'], ['POST', 'leave']] as [$method, $path]) {
            $response = $this->request($method, "/signal/{$path}", $token($this), ['Raven-Share' => $this->share]);
            $this->assertRefused($response, 'unauthenticated', ['retryable' => false]);
        }
    }

    public function test_every_request_is_refused_without_a_provider(): void
    {
        $token = $this->token('ann', 'sender');
        config(['signaling.test_principals.enabled' => false]);

        $this->assertRefused($this->request('GET', '/signal/poll', $token), 'unauthenticated');
    }

    public function test_a_principal_for_another_share_is_refused(): void
    {
        $other = '7b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002';
        foreach ([['GET', 'stream'], ['GET', 'poll'], ['POST', 'leave']] as [$method, $path]) {
            $this->assertRefused($this->request($method, "/signal/{$path}", $this->token('ann', 'sender'), ['Raven-Share' => $other]), 'access_denied');
            $this->assertRefused($this->request($method, "/signal/{$path}", $this->token('ann', 'sender'), ['Raven-Share' => 'nonsense']), 'malformed');
            $this->assertRefused($this->request($method, "/signal/{$path}", $this->token('ann', 'sender')), 'malformed');
        }
    }

    public function test_the_service_does_not_start_in_production_with_test_principals(): void
    {
        $this->app['env'] = 'production';
        config(['signaling.test_principals.enabled' => true]);

        $this->expectException(RuntimeException::class);
        $this->app->make(ConfigurationCheck::class)->ensure();
    }

    public function test_the_service_does_not_start_if_a_stream_could_outlast_the_request(): void
    {
        config(['signaling.request_limit_seconds' => 55]);
        $this->artisan('signal:check')->assertFailed();

        config(['signaling.request_limit_seconds' => 60]);
        $this->artisan('signal:check')->assertSuccessful();

        config(['signaling.reserved_workers' => 8]);
        $this->artisan('signal:check')->assertFailed();
    }
}
