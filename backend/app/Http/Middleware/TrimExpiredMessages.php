<?php

namespace App\Http\Middleware;

use App\Signaling\Principal;
use App\Signaling\Retention;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/** Removes one batch of expired messages after a verified request has been answered. */
class TrimExpiredMessages
{
    public function __construct(private readonly Retention $retention) {}

    public function handle(Request $request, Closure $next): mixed
    {
        return $next($request);
    }

    public function terminate(Request $request, Response $response): void
    {
        if ($request->attributes->has(Principal::class)) {
            try {
                $this->retention->trim();
            } catch (Throwable $exception) {
                report($exception);
            }
        }
    }
}
