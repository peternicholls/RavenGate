<?php

namespace Tests\Concurrency;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use RuntimeException;
use Tests\Support\TestPrincipals;
use Tests\TestCase;

/**
 * Base for tests that need several requests at the same moment. Each request runs in its own PHP
 * process against the disposable MariaDB database, so other processes must be able to see the data:
 * these tests commit it and clear the signaling tables between tests.
 */
abstract class ConcurrencyTestCase extends TestCase
{
    private static bool $migrated = false;

    protected string $share;

    /** @var list<WorkerProcess> */
    private array $workers = [];

    protected function setUp(): void
    {
        parent::setUp();

        if (config('database.default') !== 'mariadb') {
            throw new RuntimeException('Concurrency tests need the MariaDB test database: run scripts/acceptance-local.sh test.');
        }
        if (! self::$migrated) {
            $this->artisan('migrate:fresh')->assertSuccessful();
            self::$migrated = true;
        }
        $this->clearSignalingTables();
        $this->share = (string) Str::uuid();
    }

    protected function tearDown(): void
    {
        $this->workers = [];
        parent::tearDown();
    }

    private function clearSignalingTables(): void
    {
        Schema::disableForeignKeyConstraints();
        foreach (Schema::getTableListing(schemaQualified: false) as $table) {
            if (str_starts_with($table, 'signal_') && $table !== 'signal_capacity') {
                DB::table($table)->delete();
            }
        }
        Schema::enableForeignKeyConstraints();
    }

    protected function token(string $subject, string $role, ?string $share = null, array $changes = []): string
    {
        return TestPrincipals::token(TestPrincipals::claims($subject, $share ?? $this->share, $role, (int) (microtime(true) * 1000), $changes));
    }

    protected function job(string $method, string $path, string $token, array $headers = [], string $body = '', string $address = '192.0.2.1'): array
    {
        return ['method' => $method, 'path' => "/signal/{$path}", 'headers' => ['Authorization' => $token] + $headers, 'body' => $body, 'address' => $address];
    }

    /**
     * Starts one process for each job and releases them at the same moment.
     *
     * @return list<WorkerProcess>
     */
    protected function together(array $jobs): array
    {
        $workers = array_map(fn (array $job) => new WorkerProcess($job), array_values($jobs));
        array_push($this->workers, ...$workers);
        array_map(fn (WorkerProcess $worker) => $worker->awaitReady(), $workers);
        $start = microtime(true) + 0.03;
        array_map(fn (WorkerProcess $worker) => $worker->release($start), $workers);

        return $workers;
    }

    protected function start(array $job): WorkerProcess
    {
        return $this->together([$job])[0];
    }

    protected function waitFor(callable $condition, float $seconds = 5): void
    {
        $limit = microtime(true) + $seconds;
        while (! $condition()) {
            $this->assertLessThan($limit, microtime(true), 'The expected state was not reached in time.');
            usleep(10_000);
        }
    }
}
