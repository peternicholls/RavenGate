<?php

namespace App\Signaling;

use Illuminate\Contracts\Foundation\Application;
use RuntimeException;

/** Finds settings under which the signaling service must not run. */
class ConfigurationCheck
{
    public function __construct(private readonly Application $app) {}

    /** @return list<string> */
    public function problems(): array
    {
        $problems = [];
        $limit = $this->requestLimitMs();

        if (Protocol::ms('stream_min') > Protocol::ms('stream_max')) {
            $problems[] = 'The shortest stream lifetime is longer than the longest.';
        }
        if (max(Protocol::ms('stream_max'), Protocol::ms('poll_wait')) >= $limit) {
            $problems[] = 'A stream or poll could last as long as the request limit.';
        }
        if (Protocol::ms('direct_ping') >= Protocol::ms('reconnection') || Protocol::ms('reconnection') >= Protocol::ms('direct_period')) {
            $problems[] = 'The check-in interval must be shorter than the reconnection period, and that must be shorter than the direct period.';
        }
        if (config('signaling.reserved_workers') < 1 || config('signaling.workers') <= config('signaling.reserved_workers')) {
            $problems[] = 'SIGNALING_RESERVED_WORKERS must be at least 1 and less than SIGNALING_WORKERS.';
        }
        if (config('signaling.test_principals.enabled')
            && ! in_array($this->app->environment(), config('signaling.test_principals.environments'), true)) {
            $problems[] = 'Test principals are allowed only in the testing and acceptance environments.';
        }

        return $problems;
    }

    /** Also checks what is needed to serve requests, not only to start. */
    public function servingProblems(): array
    {
        $problems = $this->problems();

        if (strlen((string) config('signaling.hash_key')) < 32) {
            $problems[] = 'SIGNALING_HASH_KEY must have at least 32 characters.';
        }
        if (config('signaling.test_principals.enabled') && strlen((string) config('signaling.test_principals.key')) < 32) {
            $problems[] = 'SIGNALING_TEST_PRINCIPAL_KEY must have at least 32 characters.';
        }

        return $problems;
    }

    public function ensure(): void
    {
        if ($problems = $this->problems()) {
            throw new RuntimeException('Unsafe signaling configuration: '.implode(' ', $problems));
        }
    }

    /** The lower of the configured host limit and PHP's own limit, which is 0 when PHP has none. */
    private function requestLimitMs(): int
    {
        $php = (int) ini_get('max_execution_time');
        $host = (int) config('signaling.request_limit_seconds');

        return 1000 * ($php > 0 ? min($php, $host) : $host);
    }
}
