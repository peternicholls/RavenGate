<?php

namespace App\Http\Controllers\Signaling;

use App\Signaling\Clock;
use App\Signaling\ConnectionRegistry;
use App\Signaling\Delivery;
use App\Signaling\Enums\CloseReason;
use App\Signaling\Enums\ConnectionMethod;
use App\Signaling\Enums\OpenStatus;
use App\Signaling\HeldRequests;
use App\Signaling\Item;
use App\Signaling\Protocol;
use App\Signaling\Refusal;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class PollController
{
    public function __construct(
        private readonly Application $app,
        private readonly Clock $clock,
        private readonly Delivery $delivery,
        private readonly HeldRequests $held,
    ) {}

    public function __invoke(Request $request): Response
    {
        if ($request->isMethod('HEAD')) {
            return new Response('', 200, $this->headers());
        }

        $receive = ReceiveRequest::from($request);
        $endsAt = $this->clock->now()->addMilliseconds(Protocol::ms('poll_wait'));
        $opened = $this->delivery->open($receive->principal, ConnectionMethod::Poll, $receive->position, $receive->resync, null, $endsAt);

        if ($opened->status !== OpenStatus::Held) {
            return match ($opened->status) {
                OpenStatus::AlreadyConnected => $this->alreadyConnected($opened->items),
                OpenStatus::Full => $this->respond($opened->items, false, ConnectionRegistry::retryWhenFull(), 'capacity'),
                default => $this->respond($opened->items, false),
            };
        }

        $held = $this->held->hold($receive->principal, $opened, $endsAt);
        try {
            [$reason, $items] = $opened->items === [] ? $held->wait(fn () => true) : [CloseReason::Items, $opened->items];
        } catch (\Throwable $exception) {
            $held->release();
            throw $exception;
        }

        if ($reason === CloseReason::Replaced) {
            // The worker is busy until the response has gone, so the place is freed after that.
            $this->app->terminating($held->release(...));

            return $this->alreadyConnected([]);
        }
        $held->release();
        if ($reason === CloseReason::PrincipalExpired || $receive->principal->hasExpired($this->clock->now())) {
            throw Refusal::unauthenticated();
        }

        return $this->respond($items, true);
    }

    /** @param list<Item> $items */
    private function alreadyConnected(array $items): Response
    {
        return $this->respond($items, false, Protocol::ms('already_connected_retry'), 'already_connected');
    }

    /** @param list<Item> $items */
    private function respond(array $items, bool $held, int $retryAfterMs = 0, ?string $reason = null): Response
    {
        // Built as text because each item's body must stay exactly as it was stored.
        $body = sprintf(
            '{"items":[%s],"held":%s,"retry_after_ms":%d,"reason":%s}',
            implode(',', array_map(fn (Item $item) => $item->toJson(), $items)),
            $held ? 'true' : 'false',
            $retryAfterMs,
            json_encode($reason),
        );

        return new Response($body, 200, $this->headers());
    }

    private function headers(): array
    {
        return ['Content-Type' => 'application/json', 'Cache-Control' => 'no-store'];
    }
}
