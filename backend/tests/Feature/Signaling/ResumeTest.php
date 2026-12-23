<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\Peer;

class ResumeTest extends SignalingTestCase
{
    public static function methods(): array
    {
        return ['stream' => ['stream'], 'poll' => ['poll']];
    }

    private function age(int $position, int $minutes = 11): void
    {
        DB::table('signal_messages')->where('position', $position)
            ->update(['accepted_at' => $this->clock->now()->subMinutes($minutes)->format('Y-m-d H:i:s.u')]);
    }

    #[DataProvider('methods')]
    public function test_a_first_connection_starts_with_state_and_every_message(string $method): void
    {
        $ann = $this->sender();
        $bob = $this->join('bob', $this->open($ann));
        $ann->send('share_approved', ['request_id' => $bob->requestId]);
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();

        $items = $bob->receive($method);
        $this->assertSame(['state', 'share_approved', 'sdp_offer'], Peer::types($items));
        $this->assertNull($items[0]['previous_position']);
        $this->assertSame($items[0]['position'], $items[1]['previous_position']);

        // Nothing has been acknowledged, so a repeated first connection starts again.
        $bob->position = null;
        $this->assertSame(['state', 'share_approved', 'sdp_offer'], Peer::types($bob->receive($method)));
    }

    #[DataProvider('methods')]
    public function test_a_refreshed_page_receives_resync_and_no_old_setup_messages(string $method): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'old'])->assertOk();
        $bob->receive($method);
        $bob->send('ping', [], ['Raven-Applied' => (string) $bob->position])->assertOk();

        $bob->position = null;
        $items = $bob->receive($method);
        $this->assertSame('resync', $items[0]['body']['type']);
        $this->assertNotContains('sdp_offer', Peer::types($items));
    }

    public function test_a_sender_who_refreshes_after_an_unacknowledged_offer_receives_resync(): void
    {
        $ann = $this->sender();
        $bob = $this->join('bob', $this->open($ann));
        $ann->send('share_approved', ['request_id' => $bob->requestId])->assertOk();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        DB::table('signal_sessions')->update(['applied_position' => null]);

        $ann->position = null;
        $this->assertSame(['resync', 'restart'], Peer::types($ann->receive()));
    }

    #[DataProvider('methods')]
    public function test_a_position_from_an_earlier_session_receives_resync(string $method): void
    {
        [$ann, $bob] = $this->pair();
        $old = $ann->position;
        $ann->leave()->assertOk();
        $ann->receive();
        $ann->position = $old;

        $items = $ann->receive($method);
        $this->assertSame(['resync'], Peer::types($items));
        $this->assertGreaterThan($old, $items[0]['position']);
    }

    #[DataProvider('methods')]
    public function test_a_current_position_receives_only_later_messages(string $method): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => 'a']]]);
        $first = $bob->connect('poll')->json('items');
        $this->assertSame(['sdp_offer', 'ice_candidate'], Peer::types($first));

        $bob->position = $first[0]['position'];
        $this->assertSame(['ice_candidate'], Peer::types($bob->receive($method)));
    }

    #[DataProvider('methods')]
    public function test_missing_history_gives_resync_whether_or_not_the_row_exists(string $method): void
    {
        foreach (['kept', 'removed'] as $case) {
            $this->share = (string) Str::uuid();
            [$ann, $bob] = $this->pair("ann-{$case}", "bob-{$case}");
            $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'old'])->assertOk();
            $lost = $this->lastPosition($bob);
            if ($case === 'kept') {
                DB::table('signal_messages')->where('share_id', $this->share)->where('position', $lost)
                    ->update(['accepted_at' => $this->clock->now()->subMinutes(10)->format('Y-m-d H:i:s.u')]);
            } else {
                DB::table('signal_messages')->where('share_id', $this->share)->where('position', $lost)->delete();
                DB::table('signal_sessions')->where('last_position', $lost)->update(['trimmed_position' => $lost]);
            }

            $items = $bob->receive($method);
            $this->assertSame(['resync', 'restart'], Peer::types($items), $case);
            $this->assertSame(2, $items[0]['body']['state']['negotiation']);
            $this->assertSame($items[0]['position'], $items[0]['body']['position']);
        }
    }

    public function test_a_client_continues_after_its_connection_drops_straight_after_resync(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $bob->receive();
        $bob->send('ping', [], ['Raven-Applied' => (string) $bob->position]);
        $bob->position = null;
        $resync = $bob->connect('poll')->json('items.0');

        $bob->position = $resync['position'];
        $this->assertSame(['restart'], Peer::types($bob->receive()));
    }

    public function test_deleting_another_persons_messages_causes_no_resync(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $bob->receive();
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'y']);
        $annSession = DB::table('signal_messages')->max('position');
        DB::table('signal_messages')->where('position', '<', $annSession)->delete();

        $this->assertSame(['sdp_answer'], Peer::types($ann->receive()));
    }

    public function test_messages_for_the_other_person_are_not_reported_as_missing(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        foreach (['a', 'b'] as $candidate) {
            $bob->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => $candidate]]])->assertOk();
            $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => $candidate]]])->assertOk();
        }

        foreach ([$ann, $bob] as $peer) {
            $applied = $peer->position;
            foreach ($peer->receive() as $item) {
                $this->assertSame($applied, $item['previous_position']);
                $applied = $item['position'];
            }
        }
    }

    public function test_an_item_the_service_failed_to_send_is_exposed_by_the_next(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $missing = $this->lastPosition($bob);
        $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => 'a']]]);
        DB::table('signal_messages')->where('position', $missing)->delete();

        $items = $bob->connect('poll')->json('items');
        $this->assertSame($missing, $items[0]['previous_position']);
        $this->assertGreaterThan($bob->position, $items[0]['previous_position']);
    }

    public function test_acknowledgement_is_limited_to_what_was_sent(): void
    {
        [$ann, $bob] = $this->pair();
        $applied = $bob->position;
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $unsent = $this->lastPosition($bob);

        foreach (['ping' => fn () => $bob->send('ping', [], ['Raven-Applied' => (string) $unsent])] as $request) {
            $this->assertRefused($request(), 'malformed');
        }
        foreach (['stream', 'poll'] as $method) {
            $bob->position = $unsent;
            $this->assertRefused($bob->connect($method), 'malformed');
        }
        foreach (['-1', '1.5', 'x', '', ' 1', str_repeat('9', 25)] as $header) {
            $this->assertRefused($bob->send('ping', [], ['Raven-Applied' => $header]), 'malformed');
        }

        $bob->position = $applied;
        $bob->receive();
        $this->assertSame($unsent, $bob->position);
        $bob->send('ping', [], ['Raven-Applied' => (string) $unsent])->assertOk();
        $stored = fn () => (int) DB::table('signal_sessions')->where('last_position', $unsent)->value('applied_position');
        $this->assertSame($unsent, $stored());

        // An older position is accepted and changes nothing.
        $bob->send('ping', [], ['Raven-Applied' => (string) $applied])->assertOk();
        $this->assertSame($unsent, $stored());
    }

    public function test_a_poll_returns_at_most_fifty_items_and_the_rest_follow(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        for ($count = 0; $count < 55; $count++) {
            $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => (string) $count]]])->assertOk();
        }
        $this->assertCount(50, $bob->receive());
        $this->assertCount(6, $bob->receive('stream'));
    }

    public function test_each_stream_lasts_a_random_25_to_55_seconds(): void
    {
        $ann = $this->sender();
        $this->open($ann);
        $lifetimes = [];
        for ($stream = 0; $stream < 20; $stream++) {
            $opened = $this->nowMs();
            $ann->receive('stream');
            $lifetimes[] = $this->nowMs() - $opened;
        }
        $this->assertGreaterThanOrEqual(25_000, min($lifetimes));
        $this->assertLessThanOrEqual(55_000, max($lifetimes));
        $this->assertGreaterThan(10, count(array_unique($lifetimes)), 'The lifetimes are not random.');
    }
}
