<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;

class RetentionTest extends SignalingTestCase
{
    private function stored(string $text): bool
    {
        return DB::table('signal_messages')->get()->contains(fn ($row) => str_contains($row->body, $text));
    }

    public function test_after_a_quiet_period_nothing_expired_is_delivered_and_the_command_removes_it(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'expired-detail'])->assertOk();
        $this->clock->advance(600_000);
        $this->assertTrue($this->stored('expired-detail'));

        $this->artisan('signal:prune')->assertSuccessful();
        $this->assertSame(0, DB::table('signal_messages')->count());
        $this->assertStringNotContainsString('expired-detail', (string) $bob->connect('poll')->getContent());
    }

    public function test_a_message_is_kept_until_its_ten_minutes_have_passed(): void
    {
        [$ann] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'recent'])->assertOk();
        $this->clock->advance(599_999);
        $this->artisan('signal:prune')->assertSuccessful();
        $this->assertTrue($this->stored('recent'));
    }

    public function test_an_ordinary_request_removes_expired_rows_from_any_share_in_batches(): void
    {
        [$ann, $bob] = $this->pair();
        $session = DB::table('signal_sessions')->max('id');
        $old = $this->clock->now()->subMinutes(20)->format('Y-m-d H:i:s.u');
        foreach (range(1000, 1249) as $position) {
            DB::table('signal_messages')->insert(['share_id' => $this->share, 'position' => $position, 'previous_position' => 0, 'recipient_session_id' => $session, 'kind' => 'control', 'body' => '{}', 'accepted_at' => $old]);
        }
        $expired = fn () => DB::table('signal_messages')->where('position', '>=', 1000)->count();

        $dan = $this->sender('dan', '7b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002');
        $dan->send('share_created')->assertOk();
        $this->assertSame(150, $expired());
        $this->assertSame(1099, (int) DB::table('signal_sessions')->where('id', $session)->value('trimmed_position'));
        $dan->receive();
        $dan->send('ping')->assertOk();
        $this->assertSame(0, $expired());
    }

    public function test_identifiers_last_until_the_share_ends(): void
    {
        [$ann] = $this->pair();
        $envelope = $ann->envelope('ping');
        $ann->sendRaw($envelope)->assertOk();
        for ($minutes = 0; $minutes < 15; $minutes++) {
            $this->clock->advance(60_000);
            $ann->send('ping')->assertOk();
        }
        $this->artisan('signal:prune')->assertSuccessful();
        $ann->sendRaw($envelope)->assertOk()->assertJson(['duplicate' => true]);

        $this->clock->advance(86_400_000);
        $this->artisan('signal:prune')->assertSuccessful();
        $this->assertSame(0, DB::table('signal_message_ids')->count());
        $this->assertSame('expired', DB::table('signal_shares')->value('status'));
    }

    public function test_messages_are_not_kept_after_the_share_ends(): void
    {
        [$ann] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        DB::table('signal_shares')->update(['expires_at' => $this->clock->now()->format('Y-m-d H:i:s.u')]);
        $this->artisan('signal:prune')->assertSuccessful();
        $this->assertSame(0, DB::table('signal_messages')->count());
    }

    public function test_the_command_removes_old_join_records(): void
    {
        $old = fn (int $minutes) => $this->clock->now()->subMinutes($minutes)->format('Y-m-d H:i:s.u');
        foreach ([59, 61] as $minutes) {
            DB::table('signal_join_attempts')->insert(['share_hash' => 'a', 'address_hash' => 'b', 'attempted_at' => $old($minutes), 'failed' => true]);
        }
        foreach ([1439, 1441] as $minutes) {
            DB::table('signal_join_throttles')->insert(['share_hash' => "a{$minutes}", 'address_hash' => 'b', 'consecutive_failures' => 5, 'last_attempt_at' => $old($minutes)]);
        }
        $this->artisan('signal:prune')->assertSuccessful();
        $this->assertSame(1, DB::table('signal_join_attempts')->count());
        $this->assertSame(['a1439'], DB::table('signal_join_throttles')->pluck('share_hash')->map(trim(...))->all());
    }
}
