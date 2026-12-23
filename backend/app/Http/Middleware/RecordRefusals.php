<?php

namespace App\Http\Middleware;

use App\Signaling\EventLogger;
use App\Signaling\Principal;
use App\Signaling\Refusal;
use Closure;
use Illuminate\Http\Request;

/** Counts every refusal by category. It runs outside the refused transaction, which has been undone. */
class RecordRefusals
{
    public function __construct(private readonly EventLogger $events) {}

    public function handle(Request $request, Closure $next): mixed
    {
        $response = $next($request);

        // Laravel turns an exception into a response before it reaches this middleware.
        if (($refusal = $response->exception ?? null) instanceof Refusal) {
            $method = match ($request->path()) {
                'signal/stream' => 'stream',
                'signal/poll' => 'poll',
                default => null,
            };
            $this->events->refused($refusal, $method, $request->attributes->get(Principal::class)?->shareId);
        }

        return $response;
    }
}
