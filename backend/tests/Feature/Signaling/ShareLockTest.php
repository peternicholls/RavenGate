<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\Peer;

class ShareLockTest extends SignalingTestCase
{
    private int $address = 0;

    /** Fails to join from a new address each time, so that no single address is limited. */
    private function failJoins(int $times): void
    {
        for ($index = 0; $index < $times; $index++) {
            $eve = $this->peer('eve', 'receiver');
            $eve->address = '198.51.100.'.(++$this->address);
            $this->assertRefused($eve->send('share_join', ['code' => 'WRONG']), 'access_denied');
        }
    }

    private function isLocked(): bool
    {
        return DB::table('signal_shares')->where('id', $this->share)->value('locked_at') !== null;
    }

    public function test_the_20th_failure_within_an_hour_locks_the_share(): void
    {
        $ann = $this->sender();
        $code = $this->open($ann);
        $this->failJoins(19);
        $this->assertFalse($this->isLocked());
        $this->assertSame([], $ann->receive());
        $this->join('bob', $code);
        $this->assertSame(['share_request'], Peer::types($ann->receive()));

        $this->failJoins(1);
        $this->assertTrue($this->isLocked());
        $this->assertSame(['share_locked'], Peer::types($ann->receive()));
        // Someone with the right code is refused in the same way as with a wrong one.
        $this->assertRefused($this->peer('cat', 'receiver')->send('share_join', ['code' => $code]), 'access_denied');
        // Further failures do not repeat the notice.
        $this->failJoins(5);
        $this->assertSame([], $ann->receive());
    }

    public function test_failures_more_than_an_hour_old_do_not_count(): void
    {
        $this->open($this->sender());
        $this->failJoins(10);
        $this->clock->advance(3_600_000);
        $this->failJoins(19);
        $this->assertFalse($this->isLocked());
        $this->failJoins(1);
        $this->assertTrue($this->isLocked());
    }

    public function test_successful_and_blocked_attempts_do_not_count(): void
    {
        $code = $this->open($this->sender());
        $this->failJoins(14);
        $bob = $this->peer('bob', 'receiver');
        for ($index = 0; $index < 5; $index++) {
            $bob->send('share_join', ['code' => 'WRONG']);
        }
        for ($index = 0; $index < 10; $index++) {
            $this->assertRefused($bob->send('share_join', ['code' => 'WRONG']), 'limit_exceeded');
        }
        $cat = $this->peer('cat', 'receiver');
        $cat->address = '203.0.113.1';
        $cat->send('share_join', ['code' => $code])->assertOk();
        $this->assertFalse($this->isLocked());
        $this->failJoins(1);
        $this->assertTrue($this->isLocked());
    }

    public function test_an_approved_pair_can_continue_after_the_lock(): void
    {
        [$ann, $bob] = $this->pair();
        $this->failJoins(20);
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->assertSame(['sdp_offer'], Peer::types($bob->receive()));
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->assertSame(['share_locked', 'sdp_answer'], Peer::types($ann->receive()));
    }

    public function test_a_waiting_request_can_still_be_approved(): void
    {
        $ann = $this->sender();
        $bob = $this->join('bob', $this->open($ann));
        $this->failJoins(20);
        $ann->send('share_approved', ['request_id' => $bob->requestId])->assertOk();
    }

    public function test_the_lock_ends_when_the_sender_signs_in_again(): void
    {
        $ann = $this->sender();
        $code = $this->open($ann);
        $ann->claims = ['authenticated_at' => $this->nowMs()];
        $this->failJoins(20);
        $lockedAt = $this->nowMs();
        $this->clock->advance(1_000);
        $ann->send('ping')->assertOk();
        $this->assertTrue($this->isLocked());

        // Only the sender's own sign-in counts.
        $bob = $this->peer('bob', 'receiver');
        $bob->claims = ['authenticated_at' => $lockedAt + 500];
        $this->assertRefused($bob->send('share_join', ['code' => $code]), 'access_denied');
        $this->assertTrue($this->isLocked());
        $eve = $this->sender('eve');
        $eve->claims = ['authenticated_at' => $lockedAt + 500];
        $this->assertRefused($eve->connect('poll'), 'access_denied');
        $this->assertTrue($this->isLocked());

        $ann->claims = ['authenticated_at' => $lockedAt + 500];
        $ann->send('ping')->assertOk();
        $this->assertFalse($this->isLocked());
        $bob->send('share_join', ['code' => $code])->assertOk();

        // The count starts again.
        $this->clock->advance(1_000);
        $this->failJoins(19);
        $this->assertFalse($this->isLocked());
        $this->failJoins(1);
        $this->assertTrue($this->isLocked());
        $ann->send('ping')->assertOk();
        $this->assertTrue($this->isLocked(), 'The earlier sign-in must not release a later lock.');
    }

    public function test_a_sender_who_is_away_sees_the_lock_on_connecting(): void
    {
        $ann = $this->sender();
        $ann->send('share_created')->assertOk();
        $this->failJoins(20);
        $this->clock->advance(1_000);
        $ann->claims = ['authenticated_at' => $this->nowMs() - 5_000];
        $items = $ann->receive();
        $this->assertSame(['state'], Peer::types($items));
        $this->assertTrue($items[0]['body']['state']['locked']);
    }

    public function test_failures_on_an_unknown_share_do_nothing(): void
    {
        $this->share = (string) Str::uuid();
        $this->failJoins(25);
        $this->assertSame(0, DB::table('signal_shares')->count());
    }
}
