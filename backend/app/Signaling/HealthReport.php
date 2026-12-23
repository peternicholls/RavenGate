<?php

namespace App\Signaling;

use App\Models\Signaling\Claim;
use App\Models\Signaling\Connection;
use App\Models\Signaling\Event;
use App\Models\Signaling\Message;
use App\Models\Signaling\Session;
use App\Models\Signaling\Share;
use App\Signaling\Enums\ConnectionMethod;
use App\Signaling\Enums\ConnectionStatus;
use App\Signaling\Enums\SessionStatus;
use App\Signaling\Enums\ShareStatus;

/** Calculates every health figure. It only reads, takes no locks, and returns no identifiers. */
class HealthReport
{
    /** The scheduled clean-up runs every 15 minutes, so anything older than this means that it has stopped. */
    private const CLEANUP_INTERVAL_MS = 15 * 60_000;

    public function __construct(private readonly Clock $clock) {}

    /** The present state, and what was recorded in the last few minutes. */
    public function since(int $minutes): array
    {
        $now = $this->clock->now();
        $from = Clock::sql($now->subMinutes($minutes));

        $events = array_fill_keys(array_values(array_diff(EventLogger::EVENTS, ['exception'])), ['total' => 0, 'reasons' => []]);
        $rows = Event::query()->where('occurred_at', '>', $from)->toBase()
            ->selectRaw('event, reason, count(*) as number')->groupBy('event', 'reason')->orderBy('event')->orderBy('reason')->get();
        foreach ($rows as $row) {
            $events[$row->event]['total'] += $row->number;
            if ($row->reason !== null) {
                $events[$row->event]['reasons'][$row->reason] = (int) $row->number;
            }
        }

        $held = Connection::query()->where('expires_at', '>', Clock::sql($now))->get(['method', 'status']);
        $current = $held->where('status', ConnectionStatus::Current);
        $shares = fn () => Share::query()->where('status', ShareStatus::Open->value)->where('expires_at', '>', Clock::sql($now));
        $present = fn () => Session::query()->where('status', SessionStatus::Active->value)->where('present_until', '>=', Clock::sql($now));
        $expired = fn (int $extra = 0) => Message::query()->where('accepted_at', '<=', Clock::sql(Journal::deliveryLimit($now)->subMilliseconds($extra)));

        return [
            'minutes' => $minutes,
            'capacity' => [
                'workers' => config('signaling.workers'),
                'reserved' => config('signaling.reserved_workers'),
                'places' => Capacity::limit(),
                'streams' => $current->where('method', ConnectionMethod::Stream)->count(),
                'polls' => $current->where('method', ConnectionMethod::Poll)->count(),
                'closing' => $held->where('status', ConnectionStatus::Closing)->count(),
                'waiting_claims' => Claim::query()->where('expires_at', '>', Clock::sql($now))->count(),
            ],
            'shares' => [
                'open' => $shares()->count(),
                'locked' => $shares()->whereNotNull('locked_at')->count(),
                'people_present' => $present()->count(),
                'stepped_back' => $present()->whereNotNull('direct_negotiation')->count(),
            ],
            'events' => $events,
            'cleanup' => [
                'expired_messages' => $expired()->count(),
                'overdue' => $expired(self::CLEANUP_INTERVAL_MS)->exists(),
            ],
        ];
    }
}
