<?php

namespace App\Http\Controllers\Signaling;

use App\Signaling\Clock;
use App\Signaling\Delivery;
use App\Signaling\Enums\CloseReason;
use App\Signaling\Enums\ConnectionMethod;
use App\Signaling\Enums\OpenStatus;
use App\Signaling\HeldRequests;
use App\Signaling\Item;
use App\Signaling\Opened;
use App\Signaling\Principal;
use App\Signaling\Protocol;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class StreamController
{
    public function __construct(
        private readonly Clock $clock,
        private readonly Delivery $delivery,
        private readonly HeldRequests $held,
    ) {}

    public function __invoke(Request $request): Response
    {
        if ($request->isMethod('HEAD')) {
            // Checked for access like any request, but it must not take over a connection.
            return new Response('', 200, $this->headers());
        }

        $receive = ReceiveRequest::from($request);
        $endsAt = $this->clock->now()->addMilliseconds(random_int(Protocol::ms('stream_min'), Protocol::ms('stream_max')));
        $opened = $this->delivery->open($receive->principal, ConnectionMethod::Stream, $receive->position, $receive->resync, $receive->claim, $endsAt);

        return new StreamedResponse(fn () => $this->stream($receive->principal, $opened, $endsAt), 200, $this->headers());
    }

    private function stream(Principal $principal, Opened $opened, CarbonImmutable $endsAt): void
    {
        $held = $opened->status === OpenStatus::Held ? $this->held->hold($principal, $opened, $endsAt) : null;

        try {
            $this->comment();
            $this->send($principal, $opened->items);
            $commentAt = $this->clock->now();

            while ($held !== null) {
                [$reason, $items] = $held->wait(function () use (&$commentAt) {
                    $now = $this->clock->now();
                    if ($now >= $commentAt->addMilliseconds(Protocol::ms('stream_comment') - Protocol::ms('stream_check'))) {
                        $this->comment();
                        $commentAt = $now;
                    }

                    return connection_aborted() === 0;
                });

                if ($reason === CloseReason::Lifetime) {
                    // Only the end of the response remains, and the client may reconnect at once.
                    $held->release();
                }
                $this->send($principal, $items);

                if ($reason !== CloseReason::Items) {
                    break;
                }
            }
        } catch (Throwable $exception) {
            // The status has been sent, so end the stream. The client reconnects and learns more.
            report($exception);
        } finally {
            $held?->release();
        }
    }

    /** @param list<Item> $items */
    private function send(Principal $principal, array $items): void
    {
        foreach ($items as $item) {
            if ($principal->hasExpired($this->clock->now())) {
                return;
            }
            if ($item->position !== null) {
                echo "id: {$item->position}\n";
            }
            // A sender's JSON may contain line breaks between tokens. Each line needs its own field.
            echo "event: item\ndata: ", implode("\ndata: ", preg_split('/\r\n|\r|\n/', $item->toJson())), "\n\n";
        }
        flush();
    }

    /** Lets a closed connection be noticed. */
    private function comment(): void
    {
        echo ": \n\n";
        flush();
    }

    private function headers(): array
    {
        return ['Content-Type' => 'text/event-stream', 'Cache-Control' => 'no-store', 'X-Accel-Buffering' => 'no'];
    }
}
