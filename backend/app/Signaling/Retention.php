<?php

namespace App\Signaling;

use App\Models\Signaling\JoinAttempt;
use App\Models\Signaling\JoinThrottle;
use App\Models\Signaling\Message;
use App\Models\Signaling\MessageId;
use App\Models\Signaling\Session;
use App\Models\Signaling\Share;
use App\Signaling\Enums\ShareStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Removes what has expired. Delivery does not depend on this, because every read checks the
 * delivery limit itself.
 */
class Retention
{
    public function __construct(
        private readonly Clock $clock,
        private readonly ShareTransaction $transaction,
        private readonly ConnectionRegistry $registry,
    ) {}

    /** Removes one batch of expired messages from any share. Ordinary requests call this. */
    public function trim(): int
    {
        $expired = fn () => Message::query()->where('accepted_at', '<=', Clock::sql(Journal::deliveryLimit($this->clock->now())));

        return $expired()->exists() ? $this->removeMessages($expired) : 0;
    }

    /** Removes everything that has expired. The scheduled command calls this. */
    public function prune(): void
    {
        while ($this->trim() > 0);

        $now = $this->clock->now();
        foreach (Share::query()->where('status', ShareStatus::Open->value)->where('expires_at', '<=', Clock::sql($now))->pluck('id') as $id) {
            $this->transaction->settleShare($id);
        }

        $ended = Share::query()->where('status', '<>', ShareStatus::Open->value)->select('id');
        while ($this->removeMessages(fn () => Message::query()->whereIn('share_id', $ended)) > 0);
        MessageId::query()->whereIn('participant_id', DB::table('signal_participants')->whereIn('share_id', $ended)->select('id'))->delete();

        $before = fn (string $time) => Clock::sql($now->subMilliseconds(Protocol::ms($time)));
        JoinAttempt::query()->where('attempted_at', '<=', $before('join_window'))->delete();
        JoinThrottle::query()->where('last_attempt_at', '<=', $before('join_backoff_reset'))->delete();
        $this->registry->sweep();
    }

    /** @param callable(): Builder $query */
    private function removeMessages(callable $query): int
    {
        return DB::transaction(function () use ($query) {
            $rows = $query()->orderBy('accepted_at')->orderBy('position')->limit(Protocol::limit('prune_batch'))
                ->lock($this->skipLocked())->get(['share_id', 'position', 'recipient_session_id']);

            // Recorded with the removal, so that a gap can always be recognised.
            foreach ($rows->groupBy('recipient_session_id')->sortKeys() as $session => $removed) {
                Session::query()->whereKey($session)->where('trimmed_position', '<', $removed->max('position'))
                    ->update(['trimmed_position' => $removed->max('position')]);
            }
            foreach ($rows->groupBy('share_id') as $share => $removed) {
                Message::query()->where('share_id', $share)->whereIn('position', $removed->pluck('position'))->delete();
            }

            return $rows->count();
        }, ShareTransaction::ATTEMPTS);
    }

    /** Two workers trimming together take different rows instead of waiting for each other. */
    private function skipLocked(): string|bool
    {
        return DB::connection()->getDriverName() === 'sqlite' ? true : 'for update skip locked';
    }
}
