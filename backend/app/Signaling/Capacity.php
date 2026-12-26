<?php

namespace App\Signaling;

use App\Models\Signaling\CapacityLock;
use App\Models\Signaling\Claim;
use App\Models\Signaling\Connection;
use App\Models\Signaling\Session;
use App\Signaling\Enums\ConnectionMethod;
use Carbon\CarbonImmutable;

/**
 * Counts held requests against one limit, C = W - R, so that ordinary requests always have workers.
 * A replaced request counts until its worker has finished.
 */
class Capacity
{
    public function __construct(private readonly EventLogger $events) {}

    /** The most requests that may be held at once. */
    public static function limit(): int
    {
        return config('signaling.workers') - config('signaling.reserved_workers');
    }

    /** Must be taken before places are counted or changed. */
    public function lock(): void
    {
        CapacityLock::query()->lockForUpdate()->findOrFail(1);
    }

    /** Removes what a worker left behind if it stopped without clearing up. */
    public function sweep(CarbonImmutable $now): void
    {
        foreach (Connection::query()->where('expires_at', '<=', Clock::sql($now))->get() as $abandoned) {
            $abandoned->delete();
            if ($abandoned->method === ConnectionMethod::Stream) {
                $this->events->record('stream_closed', 'abandoned', 'stream', at: $now);
            }
        }
        Claim::query()->where('expires_at', '<=', Clock::sql($now))->delete();
    }

    /** Whether one more request could be held for this session. */
    public function hasRoomFor(Session $session): bool
    {
        $held = Connection::query()->pluck('session_id')->countBy();
        // A claim keeps one place for a session that has no connection at the moment.
        $places = Claim::query()->pluck('session_id')->mapWithKeys(fn (int $id) => [$id => 1])->all();
        foreach ($held as $id => $count) {
            $places[$id] = $count;
        }
        $places[$session->id] = $held->get($session->id, 0) + 1;

        return array_sum($places) <= self::limit();
    }
}
