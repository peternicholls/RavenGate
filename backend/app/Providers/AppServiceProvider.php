<?php

namespace App\Providers;

use App\Identity\PrivateDatabaseSessionHandler;
use App\Signaling\Clock;
use App\Signaling\ConfigurationCheck;
use App\Signaling\PrincipalVerifier;
use App\Signaling\SessionPrincipalVerifier;
use App\Signaling\TestPrincipalVerifier;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\ServiceProvider;
use RuntimeException;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(Clock::class);

        // Synthetic credentials are isolated to the explicitly enabled test environments.
        $this->app->bind(PrincipalVerifier::class, function (Application $app) {
            $settings = $app['config']['signaling.test_principals'];

            return $settings['enabled'] && in_array($app->environment(), $settings['environments'], true)
                ? new TestPrincipalVerifier($app->make(Clock::class), (string) $settings['key'])
                : $app->make(SessionPrincipalVerifier::class);
        });
    }

    public function boot(ConfigurationCheck $check): void
    {
        $check->ensure();

        if ($this->app->environment('production') && (
            config('session.driver') !== 'database' || ! config('session.encrypt')
            || ! config('session.secure') || ! config('session.http_only')
            || ! in_array(config('session.same_site'), ['lax', 'strict'], true)
        )) {
            throw new RuntimeException('Production requires encrypted database sessions and secure, HTTP-only cookies.');
        }

        // Laravel's default database handler also records request IP and user agent.
        $this->app['session']->extend('database', static function ($app) {
            $config = $app['config']['session'];

            return new PrivateDatabaseSessionHandler(
                $app['db']->connection($config['connection']),
                $config['table'],
                $config['lifetime'],
                $app,
            );
        });
    }
}
