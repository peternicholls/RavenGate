<?php

namespace App\Console\Commands;

use App\Signaling\Clock;
use App\Signaling\Enums\ShareStatus;
use App\Signaling\Protocol;
use App\Signaling\Retention;
use App\Signaling\ShareTransaction;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

final class BetaPrune extends Command
{
    protected $signature = 'beta:prune';

    protected $description = 'Expire signaling records and remove old beta data. Run every 15 minutes';

    public function handle(Retention $retention, Clock $clock): int
    {
        $retention->prune();
        $now = $clock->now();
        $batch = Protocol::limit('prune_batch');
        $cutoff = Clock::sql($now->subDays(7));
        do {
            $ids = DB::table('signal_events')->where('occurred_at', '<=', $cutoff)
                ->orderBy('occurred_at')->limit($batch)->pluck('id');
            DB::table('signal_events')->whereIn('id', $ids)->delete();
        } while ($ids->count() === $batch);

        // Leave closed shares in place until their original deadline. Early removal
        // would allow someone who closes shares rapidly to evade the creation quota.
        $due = fn () => DB::table('signal_shares')->where('expires_at', '<=', Clock::sql($now))
            ->where('status', '<>', ShareStatus::Open->value);
        do {
            $shares = $due()->orderBy('id')->limit($batch)->pluck('id');
            foreach ($shares as $share) {
                DB::transaction(function () use ($due, $share) {
                    if ($due()->where('id', $share)->lockForUpdate()->first() === null) {
                        return;
                    }
                    $members = DB::table('signal_participants')->where('share_id', $share)->select('id');
                    $sessions = DB::table('signal_sessions')->whereIn('participant_id', $members)->select('id');
                    DB::table('signal_connections')->whereIn('session_id', $sessions)->delete();
                    DB::table('signal_claims')->whereIn('session_id', $sessions)->delete();
                    DB::table('signal_messages')->where('share_id', $share)->delete();
                    DB::table('signal_message_ids')->whereIn('participant_id', $members)->delete();
                    DB::table('signal_sessions')->whereIn('participant_id', $members)->delete();
                    DB::table('signal_participants')->where('share_id', $share)->delete();
                    DB::table('signal_shares')->where('id', $share)->delete();
                }, ShareTransaction::ATTEMPTS);
            }
        } while ($shares->count() === $batch);

        DB::table('signal_principals')
            ->where(fn ($q) => $q->whereNull('last_seen_at')->orWhere('last_seen_at', '<=', Clock::sql($now->subHour())))
            ->whereNotIn('id', DB::table('signal_participants')->select('principal_id'))
            ->whereNotIn('id', DB::table('signal_shares')->select('owner_id'))->delete();

        if (config('session.driver') === 'database') {
            DB::connection(config('session.connection'))->table(config('session.table'))
                ->where('last_activity', '<=', $now->subMinutes((int) config('session.lifetime'))->timestamp)
                ->orWhere('purge_at', '<=', $now->timestamp)->delete();
        }
        if (config('cache.default') === 'database') {
            DB::connection(config('cache.stores.database.connection'))->table(config('cache.stores.database.table'))
                ->where('expiration', '<=', $now->timestamp)->delete();
        }
        $this->info('Expired beta records removed.');

        return self::SUCCESS;
    }
}
