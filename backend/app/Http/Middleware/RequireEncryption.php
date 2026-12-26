<?php

namespace App\Http\Middleware;

use App\Signaling\Refusal;
use Closure;
use Illuminate\Http\Request;

/**
 * Trusts only the value set by the web server itself. Headers such as X-Forwarded-Proto can be
 * sent by anyone, so they are ignored.
 */
class RequireEncryption
{
    public function handle(Request $request, Closure $next): mixed
    {
        $https = $request->server->get('HTTPS');

        if (! is_string($https) || $https === '' || strtolower($https) === 'off') {
            throw Refusal::insecureTransport();
        }

        return $next($request);
    }
}
