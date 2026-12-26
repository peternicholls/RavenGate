<?php

namespace App\Http\Middleware;

use App\Signaling\Identifier;
use App\Signaling\Principal;
use App\Signaling\Refusal;
use Closure;
use Illuminate\Http\Request;

/** Checks the Raven-Share header on requests that have no message body to name the share. */
class RequireNamedShare
{
    public function handle(Request $request, Closure $next): mixed
    {
        $share = Identifier::uuid($request->headers->get('Raven-Share')) ?? throw Refusal::malformed();

        if ($share !== $request->attributes->get(Principal::class)->shareId) {
            throw Refusal::accessDenied();
        }

        return $next($request);
    }
}
