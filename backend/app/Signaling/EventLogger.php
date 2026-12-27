<?php

namespace App\Signaling;

use App\Models\Signaling\Event;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Writes redacted operational records. Only listed fields with plain values are ever written.
 */
class EventLogger
{
    public const EVENTS = [
        'signed_in', 'sign_in_refused', 'signed_out',
        'stream_opened', 'stream_closed', 'reconnected', 'replaced', 'moved_to_polling', 'participant_timed_out',
        'share_created', 'share_approved', 'share_rejected', 'share_closed', 'share_unlocked', 'sas_mismatch', 'sas_timeout', 'transfer_gate_opened',
        'resynchronised', 'direct_connected', 'direct_lost', 'transfer_completed', 'refused', 'exception',
    ];

    /** Each field that may be written, and the form its value must have. */
    public const FIELDS = [
        'reason' => '/^[a-z_]{1,24}(:[a-z_]{1,24})?$/D',
        'method' => '/^(stream|poll)$/D',
        'share_hash' => '/^[0-9a-f]{64}$/D',
        'class' => '/^[A-Za-z0-9_\\\\]{1,200}$/D',
    ];

    public function __construct(private readonly Clock $clock, private readonly ProtectedHash $hash) {}

    /**
     * Stores an event that the health report counts. Inside a transaction it is saved or undone with
     * the change that it describes, and it is logged only once saved.
     */
    public function record(string $event, ?string $reason = null, ?string $method = null, ?string $shareId = null, ?CarbonImmutable $at = null): void
    {
        $fields = self::fields([
            'reason' => $reason,
            'method' => $method,
            'share_hash' => $shareId === null ? null : $this->hash->share($shareId),
        ]);
        Event::query()->create(['event' => self::event($event), 'occurred_at' => $at ?? $this->clock->now()] + $fields);
        DB::afterCommit(fn () => $this->write($event, $fields));
    }

    /** Called after the refused request's transaction has been undone. */
    public function refused(Refusal $refusal, ?string $method, ?string $shareId): void
    {
        try {
            $this->record('refused', implode(':', array_filter([$refusal->category, $refusal->detail()])), $method, $shareId);
        } catch (Throwable $exception) {
            // The answer matters more than its record.
            $this->exception($exception);
        }
    }

    /** @param array<string, mixed> $fields */
    public function write(string $event, array $fields = [], string $level = 'info'): void
    {
        Log::log($level, self::event($event), self::fields($fields));
    }

    public function exception(Throwable $exception): void
    {
        $class = str_contains($exception::class, '@anonymous') ? 'anonymous' : $exception::class;
        $this->write('exception', ['class' => $class], 'error');
    }

    public static function event(string $event): string
    {
        return in_array($event, self::EVENTS, true) ? $event : 'unlisted';
    }

    /** @return array<string, string> */
    public static function fields(array $fields): array
    {
        return array_filter(
            array_intersect_key($fields, self::FIELDS),
            fn ($value, string $name) => is_string($value) && preg_match(self::FIELDS[$name], $value) === 1,
            ARRAY_FILTER_USE_BOTH,
        );
    }
}
