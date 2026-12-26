<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;
use Tests\Support\Peer;

/** Covers the table under "Starting a new setup attempt" in data-model.md. */
class RecoveryAttemptTest extends SignalingTestCase
{
    private function attempt(): int
    {
        return (int) DB::table('signal_shares')->value('negotiation');
    }

    private function refresh(Peer $peer): array
    {
        $peer->position = null;

        return $peer->receive();
    }

    private function acknowledge(Peer $peer): void
    {
        $peer->send('ping', [], ['Raven-Applied' => (string) $peer->position])->assertOk();
    }

    public function test_a_peer_that_used_the_attempt_starts_a_new_one(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'one'])->assertOk();

        $items = $this->refresh($ann);
        $this->assertSame(['resync', 'restart'], Peer::types($items));
        $this->assertSame(2, $items[0]['body']['state']['negotiation']);
        $this->assertSame(2, $items[1]['body']['negotiation']);
        $this->assertSame(2, $this->attempt());

        $this->assertSame(['sdp_offer', 'restart'], Peer::types($bob->receive()));
        $this->assertRefused($bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'late']), 'state_conflict', ['reason' => 'old_negotiation']);
        $ann->send('sdp_offer', ['negotiation' => 2, 'sdp' => 'two'])->assertOk();
        $bob->send('sdp_answer', ['negotiation' => 2, 'sdp' => 'two'])->assertOk();
    }

    public function test_an_unused_attempt_with_an_offer_is_joined_from_the_beginning(): void
    {
        [$ann, $bob] = $this->pair();
        $this->acknowledge($bob);
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'one'])->assertOk();

        $items = $this->refresh($bob);
        $this->assertSame(['resync', 'share_approved', 'sdp_offer'], Peer::types($items));
        $this->assertSame(1, $this->attempt());
        $this->assertSame([], $ann->receive());
    }

    public function test_an_unused_attempt_without_an_offer_is_joined(): void
    {
        [$ann] = $this->pair();
        $this->acknowledge($ann);

        $items = $this->refresh($ann);
        $this->assertSame(['resync'], Peer::types($items));
        $this->assertSame(1, $this->attempt());
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'first'])->assertOk();
    }

    public function test_an_unused_attempt_whose_history_has_gone_starts_a_new_one(): void
    {
        [$ann, $bob] = $this->pair();
        $this->acknowledge($bob);
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'one'])->assertOk();
        DB::table('signal_messages')->update(['accepted_at' => $this->clock->now()->subMinutes(10)->format('Y-m-d H:i:s.u')]);

        $this->assertSame(['resync', 'restart'], Peer::types($this->refresh($bob)));
        $this->assertSame(2, $this->attempt());
    }

    private function finishSetup(Peer $ann, Peer $bob): void
    {
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $ann->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
        $bob->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
        $ann->receive();
        $bob->receive();
    }

    public function test_a_finished_setup_with_the_page_open_does_not_change(): void
    {
        [$ann, $bob] = $this->pair();
        $this->finishSetup($ann, $bob);

        $items = $ann->receive('poll', ['Raven-Resync' => '1']);
        $this->assertSame(['resync'], Peer::types($items));
        $this->assertTrue($items[0]['body']['state']['setup_complete']);
        $this->assertSame(1, $this->attempt());
    }

    public function test_a_lost_page_starts_again_even_after_setup_finished(): void
    {
        [$ann, $bob] = $this->pair();
        $this->finishSetup($ann, $bob);

        $this->assertSame(['resync', 'restart'], Peer::types($this->refresh($ann)));
        $this->assertSame(2, $this->attempt());
    }

    public function test_both_peers_recovering_share_one_new_attempt(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();

        $this->refresh($ann);
        $items = $this->refresh($bob);
        $this->assertSame(2, $this->attempt());
        $this->assertSame(['resync', 'restart'], Peer::types($items));
    }

    public function test_a_pending_receiver_changes_no_attempt(): void
    {
        $ann = $this->sender();
        $bob = $this->join('bob', $this->open($ann));
        $bob->receive();
        $this->acknowledge($bob);

        $this->assertSame(['resync'], Peer::types($this->refresh($bob)));
        $this->assertSame(1, $this->attempt());
    }

    public function test_an_extra_tabs_poll_does_not_disturb_setup(): void
    {
        [$ann] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->acknowledge($ann);
        $extra = $this->peer('ann', 'sender');

        $seen = null;
        $this->clock->after(1_000, function () use ($extra, &$seen) {
            $seen = $extra->connect('poll')->assertOk()->json();
        });
        $ann->receive('stream');

        $this->assertSame('already_connected', $seen['reason']);
        $this->assertFalse($seen['held']);
        $this->assertSame(2000, $seen['retry_after_ms']);
        $this->assertSame(['resync'], Peer::types($seen['items']));
        $this->assertSame(1, $this->attempt());
    }
}
