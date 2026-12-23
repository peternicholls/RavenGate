<?php

namespace App\Signaling;

use App\Models\Signaling\Claim;
use App\Models\Signaling\Connection;
use App\Models\Signaling\Session;
use App\Signaling\Enums\ConnectionMethod;
use App\Signaling\Enums\ConnectionStatus;
use App\Signaling\Enums\OpenStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Records held requests. The database decides which one is current, because server workers share
 * nothing else.
 */
class ConnectionRegistry
{
    public function __construct(
        private readonly Capacity $capacity,
        private readonly EventLogger $events,
        private readonly Clock $clock,
    ) {}

    /** Asks for the session's held connection. The share must be locked. */
    public function open(ShareContext $context, Session $session, ConnectionMethod $method, CarbonImmutable $endsAt, ?string $claim): Opened
    {
        $this->capacity->lock();
        $this->capacity->sweep($context->now);

        $current = Connection::query()->where('session_id', $session->id)->where('status', ConnectionStatus::Current->value)->first();
        $kept = Claim::query()->find($session->id);

        return $method === ConnectionMethod::Poll
            ? $this->openPoll($context, $session, $endsAt, $current, $kept)
            : $this->openStream($context, $session, $endsAt, $current, $kept, $claim);
    }

    private function openPoll(ShareContext $context, Session $session, CarbonImmutable $endsAt, ?Connection $current, ?Claim $kept): Opened
    {
        if ($current !== null || $kept !== null) {
            return new Opened(OpenStatus::AlreadyConnected);
        }
        if (! $this->capacity->hasRoomFor($session)) {
            $this->events->record('refused', 'capacity', 'poll', $context->share->id, $context->now);

            return new Opened(OpenStatus::Full);
        }

        return $this->hold($context, $session, ConnectionMethod::Poll, $endsAt);
    }

    private function openStream(ShareContext $context, Session $session, CarbonImmutable $endsAt, ?Connection $current, ?Claim $kept, ?string $claim): Opened
    {
        $returning = $claim !== null && $kept !== null && hash_equals($kept->claim_token, $claim);

        if ($claim !== null && ! $returning && ($current !== null || $kept !== null)) {
            return new Opened(OpenStatus::Replaced);
        }
        $reconnecting = $session->opening_window_at !== null && $current === null && ! $returning;
        if (! $returning) {
            $this->countOpening($session, $context->now);
        }

        $hasRoom = $this->capacity->hasRoomFor($session);
        $hasPlace = $kept !== null || Connection::query()->where('session_id', $session->id)->exists();
        if (! $hasRoom && ! $hasPlace) {
            throw Refusal::capacity(self::retryWhenFull());
        }

        if ($current !== null) {
            $this->close($context, $current);
        }
        if (! $hasRoom) {
            return new Opened(OpenStatus::Replacing, claim: $this->keepPlace($context, $session, $returning ? $claim : bin2hex(random_bytes(16))));
        }
        $kept?->delete();
        if ($reconnecting) {
            $this->events->record('reconnected', null, 'stream', $context->share->id, $context->now);
        }

        return $this->hold($context, $session, ConnectionMethod::Stream, $endsAt);
    }

    /** A random wait of 10 to 15 seconds, so that refused clients do not all return together. */
    public static function retryWhenFull(): int
    {
        return random_int(Protocol::ms('capacity_retry_min'), Protocol::ms('capacity_retry_max'));
    }

    /** Tells the older request to finish. It notices within 250 ms. */
    private function close(ShareContext $context, Connection $current): void
    {
        $current->update([
            'status' => ConnectionStatus::Closing,
            'expires_at' => $context->now->addMilliseconds(Protocol::ms('connection_grace')),
        ]);
        $this->events->record('replaced', null, $current->method->value, $context->share->id, $context->now);
    }

    private function keepPlace(ShareContext $context, Session $session, string $token): string
    {
        Claim::query()->updateOrCreate(['session_id' => $session->id], [
            'claim_token' => $token,
            'expires_at' => $context->now->addMilliseconds(Protocol::ms('claim')),
        ]);

        return $token;
    }

    private function hold(ShareContext $context, Session $session, ConnectionMethod $method, CarbonImmutable $endsAt): Opened
    {
        $token = bin2hex(random_bytes(16));
        Connection::query()->create([
            'token' => $token,
            'session_id' => $session->id,
            'method' => $method,
            'status' => ConnectionStatus::Current,
            'expires_at' => $endsAt->addMilliseconds(Protocol::ms('connection_grace')),
        ]);

        if ($method === ConnectionMethod::Stream) {
            $this->events->record('stream_opened', null, 'stream', $context->share->id, $context->now);
        } elseif ($session->last_method === ConnectionMethod::Stream && $session->direct_negotiation === null) {
            $this->events->record('moved_to_polling', null, 'poll', $context->share->id, $context->now);
        }
        // A poll by someone who has stepped back only collects what is waiting.
        if ($method === ConnectionMethod::Stream || $session->direct_negotiation === null) {
            $session->update(['last_method' => $method]);
        }

        return new Opened(OpenStatus::Held, token: $token);
    }

    /** Allows ten stream openings in each minute, so that rapid replacement cannot use up workers. */
    private function countOpening(Session $session, CarbonImmutable $now): void
    {
        $windowEnds = $session->opening_window_at?->addMilliseconds(Protocol::ms('rate_window'));

        if ($windowEnds === null || $now >= $windowEnds) {
            $session->update(['opening_window_at' => $now, 'stream_openings' => 1]);

            return;
        }
        if ($session->stream_openings >= Protocol::limit('stream_openings_per_minute')) {
            throw Refusal::limitUntil('stream_openings', Clock::millisecondsUntil($now, $windowEnds));
        }
        $session->update(['stream_openings' => $session->stream_openings + 1]);
    }

    /** Frees the place of a request that has finished. */
    public function release(string $token, string $shareId, string $reason): void
    {
        DB::transaction(function () use ($token, $shareId, $reason) {
            $this->capacity->lock();
            $connection = Connection::query()->find($token);
            if ($connection === null) {
                // It had already expired, and its end was recorded when it was removed.
                return;
            }
            $connection->delete();
            if ($connection->method === ConnectionMethod::Stream) {
                $this->events->record('stream_closed', $reason, 'stream', $shareId, $this->clock->now());
            }
        }, ShareTransaction::ATTEMPTS);
    }

    /** Removes connections and claims that have expired. */
    public function sweep(): void
    {
        DB::transaction(function () {
            $this->capacity->lock();
            $this->capacity->sweep($this->clock->now());
        }, ShareTransaction::ATTEMPTS);
    }
}
