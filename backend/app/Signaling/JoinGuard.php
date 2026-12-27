<?php

namespace App\Signaling;

use App\Models\Signaling\JoinAttempt;
use App\Models\Signaling\JoinThrottle;
use App\Signaling\Enums\Role;
use Illuminate\Database\Eloquent\Builder;

/**
 * Limits guesses at a join code. The key is the share that was asked for and the network address,
 * never the code, and it is the same whether or not the share exists.
 */
class JoinGuard
{
    public function __construct(
        private readonly Clock $clock,
        private readonly ProtectedHash $hash,
        private readonly Journal $journal,
    ) {}

    /** Creates the row before the transaction, because a missing row cannot be locked. */
    public function prepare(string $shareId, string $address): void
    {
        if (! $this->throttle($shareId, $address)->exists()) {
            JoinThrottle::query()->insertOrIgnore([...$this->key($shareId, $address), 'last_attempt_at' => Clock::sql($this->clock->now())]);
        }
    }

    /** Refuses an attempt that comes too soon. Such an attempt is not counted. */
    public function admit(ShareContext $context, string $address): JoinThrottle
    {
        $shareId = $context->principal->shareId;
        $throttle = $this->throttle($shareId, $address)->lockForUpdate()->first()
            ?? JoinThrottle::query()->create([...$this->key($shareId, $address), 'last_attempt_at' => $context->now]);

        if ($throttle->last_attempt_at <= $context->now->subMilliseconds(Protocol::ms('join_backoff_reset'))) {
            $throttle->fill(['consecutive_failures' => 0, 'blocked_until' => null]);
        }

        $window = Protocol::ms('join_window');
        // The attempt that must become an hour old before another fits.
        $oldest = JoinAttempt::query()->where($this->key($shareId, $address))
            ->where('attempted_at', '>', Clock::sql($context->now->subMilliseconds($window)))
            ->orderByDesc('attempted_at')->skip(Protocol::limit('join_attempts_per_hour') - 1)->first()?->attempted_at;

        $wait = max(
            $throttle->blocked_until === null ? 0 : Clock::millisecondsUntil($context->now, $throttle->blocked_until),
            $oldest === null ? 0 : Clock::millisecondsUntil($context->now, $oldest->addMilliseconds($window)),
        );
        if ($wait > 0) {
            throw Refusal::limitUntil('join_attempts', $wait);
        }

        return $throttle;
    }

    public function succeeded(ShareContext $context, JoinThrottle $throttle): void
    {
        $this->record($context, $throttle, failed: false);
        $throttle->update(['consecutive_failures' => 0, 'blocked_until' => null, 'last_attempt_at' => $context->now]);
    }

    /** The code was right, but the join was refused for another reason. */
    public function interrupted(ShareContext $context, JoinThrottle $throttle): void
    {
        $this->record($context, $throttle, failed: false);
        $throttle->update(['last_attempt_at' => $context->now]);
    }

    public function failed(ShareContext $context, JoinThrottle $throttle): void
    {
        $this->record($context, $throttle, failed: true);

        $failures = ($throttle->consecutive_failures ?? 0) + 1;
        $delay = self::delay($failures);
        $throttle->update([
            'consecutive_failures' => $failures,
            'blocked_until' => $delay === 0 ? null : $context->now->addMilliseconds($delay),
            'last_attempt_at' => $context->now,
        ]);
        $this->lockAfterTooManyFailures($context, $throttle->share_hash);
    }

    /** 30 seconds after the fifth failure in a row, doubling after each one up to an hour. */
    private static function delay(int $failures): int
    {
        $doublings = $failures - Protocol::limit('join_backoff_after_failures');

        return $doublings < 0 ? 0 : min(Protocol::ms('join_backoff_first') * 2 ** min($doublings, 20), Protocol::ms('join_backoff_max'));
    }

    private function lockAfterTooManyFailures(ShareContext $context, string $shareHash): void
    {
        if (! $context->isOpen() || $context->share->locked_at !== null) {
            return;
        }
        $from = $context->now->subMilliseconds(Protocol::ms('join_window'));
        if ($context->share->failures_counted_from > $from) {
            $from = $context->share->failures_counted_from;
        }
        $failures = JoinAttempt::query()->where('share_hash', $shareHash)->where('failed', true)
            ->where('attempted_at', '>', Clock::sql($from))->count();

        if ($failures >= Protocol::limit('share_lock_failures_per_hour')) {
            $context->share->update(['locked_at' => $context->now]);
            if ($sender = $context->session($context->sender())) {
                $this->journal->control($context, $sender, ['type' => 'share_locked']);
            }
        }
    }

    /** Removes the lock once the sender has signed in since it was set. */
    public function release(ShareContext $context): void
    {
        if ($context->principal->role === Role::Sender
            && $context->share?->locked_at !== null
            && $context->share->sas_failures < Protocol::limit('sas_failures')
            && $context->principal->authenticatedAt > $context->share->locked_at) {
            $context->share->update(['locked_at' => null, 'failures_counted_from' => $context->now]);
        }
    }

    private function record(ShareContext $context, JoinThrottle $throttle, bool $failed): void
    {
        JoinAttempt::query()->create([
            'share_hash' => $throttle->share_hash,
            'address_hash' => $throttle->address_hash,
            'attempted_at' => $context->now,
            'failed' => $failed,
        ]);
    }

    private function throttle(string $shareId, string $address): Builder
    {
        return JoinThrottle::query()->where($this->key($shareId, $address));
    }

    /** @return array{share_hash: string, address_hash: string} */
    private function key(string $shareId, string $address): array
    {
        return ['share_hash' => $this->hash->share($shareId), 'address_hash' => $this->hash->address($address)];
    }
}
