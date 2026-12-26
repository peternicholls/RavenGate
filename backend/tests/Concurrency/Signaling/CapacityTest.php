<?php

namespace Tests\Concurrency\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Concurrency\WorkerProcess;
use Tests\Support\Peer;

/** Eight workers with two in reserve leave six places. */
class CapacityTest extends SignalingConcurrencyTestCase
{
    /** @var list<array{string, string, string}> share, subject and role of each connected user */
    private array $people = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame([8, 2], [config('signaling.workers'), config('signaling.reserved_workers')]);

        for ($index = 0; $index < 4; $index++) {
            $this->share = (string) Str::uuid();
            $this->openPair("ann{$index}", "bob{$index}");
            $this->people[] = [$this->share, "ann{$index}", 'sender'];
            $this->people[] = [$this->share, "bob{$index}", 'receiver'];
        }
        DB::table('signal_sessions')->update(['sent_position' => DB::raw('last_position'), 'applied_position' => DB::raw('last_position')]);
    }

    /** A request from an up-to-date client, which therefore waits. */
    private function connect(int $person, string $method, array $headers = []): array
    {
        [$this->share, $subject, $role] = $this->people[$person];

        return $this->connection($method, $subject, $role, $headers + ['Last-Event-ID' => (string) $this->row($person)->last_position]);
    }

    private function row(int $person): object
    {
        [$share, , $role] = $this->people[$person];

        return DB::table('signal_sessions as s')->join('signal_participants as p', 'p.id', '=', 's.participant_id')
            ->where('p.share_id', $share)->where('p.role', $role)->where('s.status', 'active')->select('s.*')->first();
    }

    private function held(?string $status = null): int
    {
        return DB::table('signal_connections')->when($status, fn ($query) => $query->where('status', $status))->count();
    }

    private function waitForStatuses(array $workers): void
    {
        $this->waitFor(fn () => ! in_array(null, array_map(fn (WorkerProcess $worker) => $worker->status(), $workers), true), 10);
    }

    /** Fills every place with streams and returns them by person. */
    private function fill(): array
    {
        $streams = $this->together(array_map(fn (int $person) => $this->connect($person, 'stream'), range(0, 5)));
        $this->waitFor(fn () => $this->held() === 6);
        $this->waitForStatuses($streams);

        return $streams;
    }

    /** Leaves person 0's replaced stream closing for three seconds, as a killed worker does. */
    private function keepClosing(WorkerProcess $replaced): void
    {
        $replaced->finish(3);
        DB::table('signal_connections')->insert([
            'token' => str_repeat('c', 32), 'session_id' => $this->row(0)->id, 'method' => 'stream', 'status' => 'closing',
            'expires_at' => now('UTC')->addSeconds(3)->format('Y-m-d H:i:s.u'),
        ]);
    }

    /** Retries with the claim, as a client does, until the stream is held or replaced. */
    private function claimUntilHeld(int $person, WorkerProcess $refused, float $seconds = 5): WorkerProcess
    {
        $limit = microtime(true) + $seconds;
        while (true) {
            $error = $refused->finish()->json()['error'];
            $this->assertSame(['capacity', 'replacing', 500], [$error['category'], $error['reason'], $error['retry_after_ms']]);
            usleep(100_000);
            $refused = $this->start($this->connect($person, 'stream', ['Raven-Claim' => $error['claim']]));
            $this->waitForStatuses([$refused]);
            if ($refused->status() === 200) {
                return $refused;
            }
            $this->assertLessThan($limit, microtime(true), 'The replacement was never held.');
        }
    }

    public function test_six_connections_are_held_in_any_mix_and_a_seventh_is_not(): void
    {
        foreach ([6, 3, 0] as $streams) {
            $jobs = array_map(fn (int $person) => $this->connect($person, $person < $streams ? 'stream' : 'poll'), range(0, 7));
            $workers = $this->together($jobs);
            $this->waitFor(fn () => count(array_filter($workers, fn (WorkerProcess $worker) => $worker->status() === null || ! $worker->poll())) >= 2);
            usleep(300_000);
            $this->assertSame(6, $this->held('current'));

            $refused = 0;
            foreach ($workers as $worker) {
                if (! $worker->poll()) {
                    $refused++;
                    $worker->status() === 503
                        ? $this->assertSame(['capacity', true], [$worker->json()['error']['category'], $worker->json()['error']['retryable']])
                        : $this->assertSame([[], false, 'capacity'], [$worker->json()['items'], $worker->json()['held'], $worker->json()['reason']]);
                    $wait = $worker->json()['error']['retry_after_ms'] ?? $worker->json()['retry_after_ms'];
                    $this->assertGreaterThanOrEqual(10_000, $wait);
                    $this->assertLessThanOrEqual(15_000, $wait);
                }
            }
            $this->assertSame(2, $refused);
            array_map(fn (WorkerProcess $worker) => $worker->kill(), $workers);
            DB::table('signal_connections')->delete();
        }
    }

    public function test_a_poll_at_capacity_still_returns_waiting_items(): void
    {
        $this->fill();
        [$this->share, $ann] = $this->people[6];
        $this->here($this->message($ann, 'sender', 'sdp_offer', ['negotiation' => 1, 'sdp' => 'x']))->assertOk();
        [, $bob] = $this->people[7];
        $before = DB::table('signal_messages')->where('share_id', $this->share)->max('position') - 1;
        $poll = $this->here($this->connection('poll', $bob, 'receiver', ['Last-Event-ID' => (string) $this->row(7)->sent_position]))->json();
        $this->assertSame([['sdp_offer'], 'capacity'], [Peer::types($poll['items']), $poll['reason']]);
        $this->assertGreaterThan(0, $before);
    }

    public function test_everyone_can_replace_their_stream_at_once_when_full(): void
    {
        $older = $this->fill();
        $samples = [];
        $slowest = 0;
        $sample = function () use (&$samples, &$slowest) {
            $samples[] = $this->held();
            $this->share = $this->people[6][0];
            $started = microtime(true);
            $this->here($this->message($this->people[6][1], 'sender', 'ping'))->assertOk();
            $slowest = max($slowest, microtime(true) - $started);
        };

        $waiting = $this->together(array_map(fn (int $person) => $this->connect($person, 'stream'), range(0, 5)));
        $newest = [];
        $limit = microtime(true) + 10;
        $claims = [];
        while (count($newest) < 6) {
            $this->assertLessThan($limit, microtime(true), 'Not every replacement was held.');
            $sample();
            foreach ($waiting as $person => $worker) {
                if ($worker->status() === 200) {
                    $newest[$person] = $worker;
                    unset($waiting[$person]);
                } elseif (! $worker->poll()) {
                    $claims[$person] = $worker->json()['error']['claim'];
                    unset($waiting[$person]);
                }
            }
            $due = array_diff_key($claims, $waiting, $newest);
            if ($waiting === [] && $due !== []) {
                usleep(300_000);
                $started = $this->together(array_map(fn (int $person) => $this->connect($person, 'stream', ['Raven-Claim' => $claims[$person]]), array_keys($due)));
                $waiting = array_combine(array_keys($due), $started);
            }
        }
        $sample();

        $this->assertLessThanOrEqual(6, max($samples), 'Held and closing connections together.');
        $this->assertLessThan(1.0, $slowest, 'An ordinary request took too long.');
        foreach ($older as $stream) {
            $this->assertSame(['replaced'], Peer::types(Peer::events($stream->finish(3)->body())));
        }
        $this->assertSame([6, 6], [$this->held('current'), $this->held()]);
        $this->assertCount(6, array_filter($newest, fn (WorkerProcess $stream) => $stream->poll()));
        $this->assertSame(0, DB::table('signal_claims')->count());
    }

    public function test_the_newest_of_several_claims_wins(): void
    {
        $streams = $this->fill();
        $first = $this->start($this->connect(0, 'stream'))->finish()->json()['error']['claim'];
        // Otherwise a slow start would find the place already free, and be given it.
        $this->keepClosing($streams[0]);
        $refused = $this->start($this->connect(0, 'stream'));
        $second = $refused->finish()->json()['error']['claim'];
        $this->assertNotSame($first, $second);
        $this->assertSame(1, DB::table('signal_claims')->count());

        $old = $this->start($this->connect(0, 'stream', ['Raven-Claim' => $first]))->finish();
        $this->assertSame([200, ['replaced']], [$old->status(), Peer::types(Peer::events($old->body()))]);
        // Another tab's poll does not disturb the claim.
        $poll = $this->start($this->connect(0, 'poll'))->finish()->json();
        $this->assertSame(['already_connected', false], [$poll['reason'], $poll['held']]);

        $this->assertTrue($this->claimUntilHeld(0, $refused)->poll());
    }

    public function test_an_unknown_or_expired_claim(): void
    {
        $unknown = ['Raven-Claim' => str_repeat('a', 32)];
        // With no connection or claim, it is a new opening.
        $stream = $this->start($this->connect(0, 'stream', $unknown));
        $this->waitForStatuses([$stream]);
        $this->assertSame([200, 1], [$stream->status(), $this->held('current')]);
        $this->assertSame(1, $this->row(0)->stream_openings);

        // With a current connection, it has been replaced.
        $late = $this->start($this->connect(0, 'stream', $unknown))->finish();
        $this->assertSame(['replaced'], Peer::types(Peer::events($late->body())));
        $this->assertTrue($stream->poll());
        $this->assertSame(1, $this->row(0)->stream_openings);

        // An expired claim keeps no place.
        $stream->kill();
        DB::table('signal_connections')->delete();
        DB::table('signal_claims')->insert(['session_id' => $this->row(6)->id, 'claim_token' => str_repeat('b', 32), 'expires_at' => '2026-01-01 00:00:00.000000']);
        $this->fill();
        $refused = $this->start($this->connect(6, 'stream', ['Raven-Claim' => str_repeat('b', 32)]))->finish();
        $this->assertSame([503, null], [$refused->status(), $refused->json()['error']['reason'] ?? null]);
    }

    public function test_a_claim_keeps_its_place_from_others(): void
    {
        $streams = $this->fill();
        $refused = $this->start($this->connect(0, 'stream'));
        $refused->finish();
        $streams[0]->finish(3);
        $this->assertSame(5, $this->held());
        $this->assertSame(503, $this->start($this->connect(6, 'stream'))->finish()->status());
        $this->claimUntilHeld(0, $refused);
        $this->assertSame(6, $this->held('current'));
    }

    public function test_a_poll_is_not_blocked_by_the_one_that_has_just_finished(): void
    {
        for ($round = 0; $round < 5; $round++) {
            [$this->share, $ann] = $this->people[0];
            $poll = $this->start($this->connect(1, 'poll'));
            $this->waitFor(fn () => $this->held() === 1);
            $this->here($this->message($ann, 'sender', $round === 0 ? 'sdp_offer' : 'ice_candidate', ['negotiation' => 1] + ($round === 0 ? ['sdp' => 'x'] : ['candidates' => [['c' => 1]]])))->assertOk();
            $this->waitFor(fn () => str_ends_with($poll->body(), '}'), 2);
            // The answer has arrived, whether or not the worker has quite finished.
            $next = $this->start($this->connect(1, 'poll', ['Last-Event-ID' => (string) $poll->json()['items'][0]['position']]));
            $this->waitFor(fn () => $this->held('current') === 1, 2);
            $next->kill();
            DB::table('signal_connections')->delete();
        }
    }

    public function test_a_worker_that_stops_while_closing_delays_its_replacement_by_about_three_seconds(): void
    {
        $streams = $this->fill();
        $refused = $this->start($this->connect(0, 'stream'));
        $refused->finish();
        $this->keepClosing($streams[0]);
        $started = microtime(true);
        $this->claimUntilHeld(0, $refused);
        $delay = microtime(true) - $started;
        $this->assertGreaterThan(2.5, $delay);
        $this->assertLessThan(4.0, $delay);
    }

    public function test_a_killed_streams_place_is_recovered(): void
    {
        $streams = $this->fill();
        $streams[0]->kill();
        // The row stays until it expires, because a killed worker cannot remove it.
        $this->assertSame(503, $this->start($this->connect(6, 'stream'))->finish()->status());
        DB::table('signal_connections')->where('session_id', $this->row(0)->id)->update(['expires_at' => now('UTC')->subSecond()->format('Y-m-d H:i:s.u')]);
        $stream = $this->start($this->connect(6, 'stream'));
        $this->waitForStatuses([$stream]);
        $this->assertSame(200, $stream->status());
    }
}
