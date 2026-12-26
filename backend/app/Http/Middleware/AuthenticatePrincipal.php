<?php

namespace App\Http\Middleware;

use App\Signaling\Principal;
use App\Signaling\PrincipalVerifier;
use App\Signaling\Refusal;
use Closure;
use Illuminate\Http\Request;

class AuthenticatePrincipal
{
    public function __construct(private readonly PrincipalVerifier $verifier) {}

    public function handle(Request $request, Closure $next): mixed
    {
        $request->attributes->set(Principal::class, $this->verifier->verify($request->headers->get('Authorization')));

        // Addresses can reach logs, so nothing may be sent in one.
        if ((string) $request->server->get('QUERY_STRING') !== '') {
            throw Refusal::malformed();
        }

        return $next($request);
    }
}
