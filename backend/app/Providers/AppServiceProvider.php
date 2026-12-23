<?php

namespace App\Providers;

use App\Signaling\Clock;
use App\Signaling\ConfigurationCheck;
use App\Signaling\NoPrincipalVerifier;
use App\Signaling\PrincipalVerifier;
use App\Signaling\TestPrincipalVerifier;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(Clock::class);

        // Phase 003 replaces this with the real sign-in provider.
        $this->app->bind(PrincipalVerifier::class, function (Application $app) {
            $settings = $app['config']['signaling.test_principals'];

            return $settings['enabled'] && in_array($app->environment(), $settings['environments'], true)
                ? new TestPrincipalVerifier($app->make(Clock::class), (string) $settings['key'])
                : new NoPrincipalVerifier;
        });
    }

    public function boot(ConfigurationCheck $check): void
    {
        $check->ensure();
    }
}
