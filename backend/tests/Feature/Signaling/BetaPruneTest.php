<?php

namespace Tests\Feature\Signaling;

use App\Signaling\Clock;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class BetaPruneTest extends SignalingTestCase
{
    public function test_expired_shares_and_their_private_rows_are_removed_without_affecting_other_shares(): void
    {
        [$sender] = $this->pair();
        $sender->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'stale'])->assertOk();
        $this->clock->advance(86_400_000);
        $live = (string) Str::uuid();
        $this->pair('ann', 'cora', $live);
        $this->artisan('beta:prune')->assertSuccessful();
        $this->artisan('beta:prune')->assertSuccessful();
        $this->assertSame([$live], DB::table('signal_shares')->pluck('id')->all());
        $this->assertDatabaseCount('signal_principals', 2);
        $this->assertDatabaseCount('signal_participants', 2);
        $this->assertDatabaseCount('signal_sessions', 2);
        $this->assertDatabaseMissing('signal_messages', ['share_id' => $this->share]);
        $this->assertDatabaseHas('signal_message_ids', ['participant_id' => DB::table('signal_participants')->min('id')]);
    }

    public function test_cleanup_bounds_events_orphan_principals_and_expired_web_sessions(): void
    {
        config(['session.driver' => 'database', 'session.lifetime' => 120, 'cache.default' => 'database']);
        $now = $this->clock->now();
        foreach ([0, 1] as $age) {
            DB::table('signal_events')->insert(['event' => 'exception', 'occurred_at' => Clock::sql($now->subDays(7 * $age))]);
            DB::table('signal_principals')->insert(['identity_hash' => hash('sha256', (string) $age), 'last_seen_at' => Clock::sql($now->subHours($age))]);
            DB::table('sessions')->insert(['id' => "test-{$age}", 'last_activity' => $now->subHours(2 * $age)->timestamp, 'payload' => 'empty']);
            DB::table('cache')->insert(['key' => "test-{$age}", 'value' => 'empty', 'expiration' => $now->addSecond()->subMinutes($age)->timestamp]);
        }
        $this->artisan('beta:prune')->assertSuccessful();
        foreach (['signal_events', 'signal_principals', 'sessions', 'cache'] as $table) {
            $this->assertDatabaseCount($table, 1);
        }
        $this->assertDatabaseHas('sessions', ['id' => 'test-0']);
        $this->assertDatabaseHas('cache', ['key' => 'test-0']);
    }

    public function test_absolute_session_deadline_wins_even_after_recent_activity(): void
    {
        config(['session.driver' => 'database', 'session.lifetime' => 480]);
        $now = $this->clock->now()->timestamp;
        foreach ([0, 1] as $offset) {
            DB::table('sessions')->insert([
                'id' => "expiry-{$offset}", 'last_activity' => $now,
                'purge_at' => $now + $offset, 'payload' => 'opaque',
            ]);
        }
        $this->artisan('beta:prune')->assertSuccessful();
        $this->assertDatabaseMissing('sessions', ['id' => 'expiry-0']);
        $this->assertDatabaseHas('sessions', ['id' => 'expiry-1']);
    }

    public function test_a_closed_share_is_retained_until_its_original_deadline_for_abuse_limits(): void
    {
        $this->pair();
        DB::table('signal_shares')->update(['status' => 'closed']);
        $this->clock->advance(86_399_999);
        $this->artisan('beta:prune')->assertSuccessful();
        $this->assertDatabaseCount('signal_shares', 1);
        $this->clock->advance(1);
        $this->artisan('beta:prune')->assertSuccessful();
        $this->assertDatabaseCount('signal_shares', 0);
    }
}
