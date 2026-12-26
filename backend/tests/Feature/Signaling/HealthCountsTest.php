<?php

namespace Tests\Feature\Signaling;

use App\Signaling\HealthReport;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\Peer;

class HealthCountsTest extends SignalingTestCase
{
    private function report(int $minutes = 60): array
    {
        return $this->app->make(HealthReport::class)->since($minutes);
    }

    private function counts(int $minutes = 60): array
    {
        return $this->report($minutes)['events'];
    }

    /** Forgets what preparing the test recorded. */
    private function startCounting(): void
    {
        DB::table('signal_events')->delete();
    }

    public function test_nothing_is_reported_before_anything_happens(): void
    {
        $this->assertSame([0], array_values(array_unique(array_column($this->counts(), 'total'))));
        $this->assertSame(['workers' => 8, 'reserved' => 2, 'places' => 6], array_slice($this->report()['capacity'], 0, 3));
    }

    public function test_streams_reconnects_and_closures(): void
    {
        [$ann, $bob] = $this->pair();
        $this->startCounting();

        for ($index = 0; $index < 3; $index++) {
            $bob->receive('stream');
            $ann->send('ping')->assertOk();
        }
        $ann->receive('stream');
        $bob->claims = ['session_expiry' => $this->nowMs() + 2_000];
        $bob->connect('stream')->streamedContent();
        $bob->claims = [];
        $this->clock->after(1_000, fn () => $ann->leave()->assertOk());
        $bob->receive('stream');

        $counts = $this->counts();
        $this->assertSame(['total' => 6, 'reasons' => []], $counts['stream_opened']);
        $this->assertSame(['total' => 4, 'reasons' => []], $counts['reconnected']);
        $this->assertSame(['total' => 6, 'reasons' => ['lifetime' => 4, 'principal_expired' => 1, 'session_ended' => 1]], $counts['stream_closed']);
        $this->assertSame(0, $counts['refused']['total']);
    }

    public function test_replacements_and_moves_to_polling(): void
    {
        [$ann, $bob] = $this->pair();
        $this->startCounting();

        // A new stream replaces an open one, twice, and a waiting poll, once.
        foreach (['stream', 'stream', 'poll'] as $older) {
            $inner = null;
            $this->clock->after(1_000, function () use ($bob, &$inner) {
                $inner = $bob->connect('stream');
            });
            $older === 'poll' ? $bob->connect('poll') : $bob->connect('stream')->streamedContent();
            $inner->streamedContent();
            $ann->send('ping')->assertOk();
        }
        // Several polls after a stream are one move.
        $bob->receive('poll');
        $bob->receive('poll');
        // Someone who only polls has not moved.
        $ann->receive('poll');

        $counts = $this->counts();
        $this->assertSame(['total' => 3, 'reasons' => []], $counts['replaced']);
        $this->assertSame(['total' => 5, 'reasons' => []], $counts['stream_opened']);
        $this->assertSame(['lifetime' => 3, 'replaced' => 2], $counts['stream_closed']['reasons']);
        // The poll that was replaced followed a stream, so it was a move too.
        $this->assertSame(2, $counts['moved_to_polling']['total']);
    }

    public function test_a_stream_whose_worker_stopped_is_counted_as_closed_once(): void
    {
        [, $bob] = $this->pair();
        $this->startCounting();
        $this->clock->after(1_000, fn () => DB::table('signal_connections')->update(['expires_at' => '2027-01-01 00:00:00.000000']));
        $this->clock->after(2_000, fn () => $this->artisan('signal:prune')->assertSuccessful());
        $bob->connect('stream')->streamedContent();
        $this->assertSame(['total' => 1, 'reasons' => ['abandoned' => 1]], $this->counts()['stream_closed']);
    }

    public function test_timeouts(): void
    {
        [$ann, $bob] = $this->pair();
        $this->startCounting();
        $this->clock->advance(100_000);
        $ann->send('ping')->assertOk();
        $this->clock->advance(21_000);
        $ann->send('ping')->assertOk();
        $ann->send('ping')->assertOk();
        $this->assertSame(1, $this->counts()['participant_timed_out']['total']);

        // Leaving is not a timeout.
        $ann->leave()->assertOk();
        $this->assertSame(1, $this->counts()['participant_timed_out']['total']);
    }

    public function test_direct_connections_and_completion(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        foreach ([$ann, $bob] as $peer) {
            $peer->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
        }
        $bob->receive('stream');
        $ann->send('ping')->assertOk();
        $this->startCounting();
        $report = fn (Peer $peer, string $state) => $peer->send('ping', [], ['Raven-Direct' => $state, 'Raven-Negotiation' => '1'])->assertOk();

        // Repeated check-ins are one report, and collecting by poll is not a move to polling.
        foreach ([$ann, $bob, $bob, $bob] as $peer) {
            $report($peer, 'connected');
        }
        $bob->receive('poll');
        $this->assertSame(2, $this->report()['shares']['stepped_back']);
        $this->artisan('signal:test-transfer', ['share' => $this->share])->assertSuccessful();
        $bob->send('transfer_complete', [], ['Raven-Negotiation' => '1'])->assertOk();
        $bob->send('transfer_complete', [], ['Raven-Negotiation' => '1'])->assertOk();

        [$dan, $eve] = $this->pair('dan', 'eve', $this->share = (string) Str::uuid());
        $dan->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $eve->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $report($dan, 'lost');
        $report($eve, 'lost');

        $counts = $this->counts();
        $this->assertSame([2, 1, 1, 0], array_map(fn ($event) => $counts[$event]['total'], ['direct_connected', 'direct_lost', 'transfer_completed', 'moved_to_polling']));
        $this->clock->advance(10 * 60_000 + 1);
        $this->assertSame(0, $this->report()['shares']['stepped_back']);
    }

    public function test_resynchronisations(): void
    {
        [$ann, $bob] = $this->pair();
        $this->startCounting();
        $bob->receive('poll', ['Raven-Resync' => '1']);
        $bob->receive('poll', ['Raven-Resync' => '1']);
        $bob->position = null;
        $bob->receive();
        $this->assertSame(['total' => 3, 'reasons' => ['page_lost' => 1, 'requested' => 2]], $this->counts()['resynchronised']);
    }

    public function test_refusals_by_category(): void
    {
        [$ann, $bob] = $this->pair();
        $this->startCounting();
        $expected = [];
        $cause = function (string $reason, int $times, callable $request) use (&$expected) {
            for ($index = 0; $index < $times; $index++) {
                $this->assertGreaterThanOrEqual(400, $request()->status(), $reason);
            }
            $expected[$reason] = $times;
        };

        $cause('insecure_transport', 1, fn () => $this->call('GET', 'http://localhost/signal/poll'));
        $cause('unauthenticated', 2, fn () => $this->request('GET', '/signal/poll', null));
        $cause('oversized', 3, fn () => $ann->sendRaw(str_repeat('x', 8193)));
        $cause('malformed', 4, fn () => $ann->sendRaw('{'));
        $cause('unsupported_version', 1, fn () => $ann->send('ping', [], [], ['version' => 2]));
        $cause('access_denied', 2, fn () => $this->peer('eve', 'receiver')->connect('poll'));
        $cause('state_conflict:not_ready', 3, fn () => $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x']));
        $cause('state_conflict:already_approved', 1, fn () => $ann->send('share_approved', ['request_id' => (string) Str::uuid()]));

        DB::table('signal_participants')->update(['candidates_used' => 200]);
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $cause('limit_exceeded:candidates', 2, fn () => $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 1]]]));
        DB::table('signal_sessions')->update(['stream_openings' => 10, 'opening_window_at' => $this->clock->now()->format('Y-m-d H:i:s.u')]);
        $cause('limit_exceeded:stream_openings', 1, fn () => $bob->connect('stream'));

        config(['signaling.workers' => 3, 'signaling.reserved_workers' => 3]);
        DB::table('signal_sessions')->update(['stream_openings' => 0]);
        $cause('capacity', 2, fn () => $bob->connect('stream'));
        $this->assertSame('capacity', $bob->connect('poll')->json('reason'));
        $expected['capacity']++;

        ksort($expected);
        $this->assertSame(['total' => array_sum($expected), 'reasons' => $expected], $this->counts()['refused']);
        $this->assertSame(0, $this->counts()['stream_opened']['total']);
    }

    public function test_a_change_that_is_undone_records_nothing(): void
    {
        [$ann, $bob] = $this->pair();
        $this->startCounting();
        // Limits refuse this stream after it has been recognised as a reconnection.
        $bob->receive('stream');
        DB::table('signal_sessions')->update(['stream_openings' => 10, 'opening_window_at' => $this->clock->now()->format('Y-m-d H:i:s.u')]);
        $this->assertRefused($bob->connect('stream'), 'limit_exceeded');
        $this->assertSame([1, 0, 1], [$this->counts()['stream_opened']['total'], $this->counts()['reconnected']['total'], $this->counts()['refused']['total']]);
    }

    public function test_only_the_chosen_period_is_counted(): void
    {
        [, $bob] = $this->pair();
        $this->startCounting();
        $bob->sendRaw('{');
        $this->clock->advance(10 * 60_000);
        $bob->sendRaw('{');
        $this->assertSame([1, 2], [$this->counts(5)['refused']['total'], $this->counts(15)['refused']['total']]);
    }

    public function test_the_present_state(): void
    {
        [$ann, $bob] = $this->pair();
        $this->join('cat', $this->open($this->sender('dan', $other = (string) Str::uuid())), $other);
        DB::table('signal_shares')->where('id', $other)->update(['locked_at' => '2027-01-01 12:00:00.000000']);
        $during = null;
        $this->clock->after(1_000, function () use (&$during) {
            $during = $this->report();
        });
        $bob->connect('stream')->streamedContent();

        $this->assertSame(['workers' => 8, 'reserved' => 2, 'places' => 6, 'streams' => 1, 'polls' => 0, 'closing' => 0, 'waiting_claims' => 0], $during['capacity']);
        $this->assertSame(['open' => 2, 'locked' => 1, 'people_present' => 4, 'stepped_back' => 0], $during['shares']);
        $this->assertFalse($during['cleanup']['overdue']);

        // Nothing has asked the service for anything for half an hour, and no clean-up has run.
        $this->clock->advance(30 * 60_000);
        $report = $this->report();
        $this->assertTrue($report['cleanup']['overdue']);
        $this->assertSame(0, $report['shares']['people_present']);
        $this->artisan('signal:prune');
        $this->assertSame(['expired_messages' => 0, 'overdue' => false], $this->report()['cleanup']);
    }

    public function test_the_command_shows_the_same_figures_and_no_identifiers(): void
    {
        [, $bob] = $this->pair();
        $bob->sendRaw('{');
        Artisan::call('signal:health', ['--json' => true, '--minutes' => 5]);
        $this->assertSame($this->report(5), json_decode(Artisan::output(), true));

        Artisan::call('signal:health', ['--minutes' => 5]);
        $text = Artisan::output();
        $this->assertStringContainsString('malformed', $text);
        $hash = DB::table('signal_events')->whereNotNull('share_hash')->value('share_hash');
        foreach ([$this->share, $hash, 'bob', '192.0.2.10'] as $value) {
            $this->assertStringNotContainsString($value, $text);
        }
        $this->artisan('signal:health', ['--minutes' => 'x'])->assertFailed();
    }
}
