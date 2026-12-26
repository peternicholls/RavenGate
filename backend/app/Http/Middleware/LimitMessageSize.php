<?php

namespace App\Http\Middleware;

use App\Signaling\Protocol;
use App\Signaling\Refusal;
use Closure;
use Illuminate\Http\Request;

class LimitMessageSize
{
    public function handle(Request $request, Closure $next): mixed
    {
        if (strlen($request->getContent()) > Protocol::limit('message_bytes')) {
            throw Refusal::oversized();
        }

        return $next($request);
    }
}
