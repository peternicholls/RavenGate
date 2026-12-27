<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Http\Request;
use Illuminate\Pipeline\Pipeline;

/** Synthetic test principals never need cookies. Real grants require the web login session. */
final class SignalSession
{
    public function handle(Request $request, Closure $next): mixed
    {
        if (config('signaling.test_principals.enabled')
            && app()->environment(config('signaling.test_principals.environments'))) {
            return $next($request);
        }

        return app(Pipeline::class)->send($request)
            ->through([EncryptCookies::class, ReadOnlySignalSession::class])->then($next);
    }
}
