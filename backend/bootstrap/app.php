<?php

use App\Http\Middleware\AuthenticatePrincipal;
use App\Http\Middleware\LimitMessageSize;
use App\Http\Middleware\RecordRefusals;
use App\Http\Middleware\RequireEncryption;
use App\Http\Middleware\SignalSession;
use App\Http\Middleware\TrimExpiredMessages;
use App\Signaling\EventLogger;
use App\Signaling\Refusal;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        then: function (): void {
            // The order matters: encryption, then size, then the principal.
            Route::middleware([RecordRefusals::class, RequireEncryption::class, LimitMessageSize::class, SignalSession::class, AuthenticatePrincipal::class, TrimExpiredMessages::class])
                ->group(__DIR__.'/../routes/signaling.php');
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {
        //
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontReport(Refusal::class);

        // Exception messages can contain query values and message content, so only the class is logged.
        $exceptions->report(function (Throwable $exception): bool {
            app(EventLogger::class)->exception($exception);

            return false;
        });

        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('signal/*') || $request->expectsJson(),
        );

        // Even with debugging on, a signaling response never describes an internal error.
        $exceptions->render(function (Throwable $exception, Request $request) {
            if ($request->is('signal/*') && ! $exception instanceof Refusal && ! $exception instanceof HttpExceptionInterface) {
                return response()->json(['error' => ['category' => 'internal', 'retryable' => true]], 500);
            }
        });
    })->create();
