<?php

namespace Tests\Concurrency\Signaling;

use App\Signaling\ProtectedHash;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Concurrency\WorkerProcess;

/** Each test leaves part of an allowance and sends more requests than it admits at one moment. */
class LimitRaceTest extends SignalingConcurrencyTestCase
{
    /** @return array<int, int> how many responses had each status */
    private function statuses(array $workers): array
    {
        $counts = array_count_values(array_map(fn (WorkerProcess $worker) => $worker->finish()->status(), $workers));
        ksort($counts);

        return $counts;
    }

    private function sessionOf(string $role): int
    {
        return (int) DB::table('signal_sessions as s')->join('signal_participants as p', 'p.id', '=', 's.participant_id')
            ->where('p.share_id', $this->share)->where('p.role', $role)->where('s.status', 'active')->value('s.id');
    }

    public function test_messages(): void
    {
        $this->openPair();
        $session = $this->sessionOf('sender');
        $participant = DB::table('signal_sessions')->where('id', $session)->value('participant_id');
        $used = DB::table('signal_message_ids')->where('session_id', $session)->count();
        DB::table('signal_message_ids')->insert(array_map(fn () => [
            'participant_id' => $participant, 'session_id' => $session, 'msg_id' => (string) Str::uuid(),
            'accepted_at' => now('UTC')->format('Y-m-d H:i:s.u'), 'result' => '[]',
        ], range(1, 57 - $used)));

        $jobs = array_map(fn () => $this->message('ann', 'sender', 'ping'), range(1, 8));
        $this->assertSame([200 => 3, 429 => 5], $this->statuses($this->together($jobs)));
        $this->assertSame(60, DB::table('signal_message_ids')->where('session_id', $session)->count());
    }

    public function test_candidates(): void
    {
        $this->openPair();
        $this->here($this->message('ann', 'sender', 'sdp_offer', ['negotiation' => 1, 'sdp' => 'x']))->assertOk();
        DB::table('signal_participants')->where('role', 'receiver')->update(['candidates_used' => 190]);

        $batch = ['negotiation' => 1, 'candidates' => array_fill(0, 4, ['c' => 1])];
        $workers = $this->together(array_map(fn () => $this->message('bob', 'receiver', 'ice_candidate', $batch), range(1, 6)));
        $this->assertSame([200 => 2, 429 => 4], $this->statuses($workers));
        $this->assertSame(198, DB::table('signal_participants')->where('role', 'receiver')->value('candidates_used'));
        foreach ($workers as $worker) {
            if ($worker->status() === 429) {
                $this->assertSame(2, $worker->json()['error']['remaining']);
            }
        }
    }

    public function test_joins_to_a_known_and_an_unknown_share(): void
    {
        $this->openShare('ann');
        foreach ([$this->share, (string) Str::uuid()] as $share) {
            $this->share = $share;
            $jobs = array_map(fn (int $index) => $this->message("eve{$index}", 'receiver', 'share_join', ['code' => 'WRONG']), range(1, 8));
            $this->assertSame([403 => 5, 429 => 3], $this->statuses($this->together($jobs)));
            $hash = $this->app->make(ProtectedHash::class)->share($share);
            $this->assertSame(5, DB::table('signal_join_attempts')->where('share_hash', $hash)->count());
            $this->assertSame(5, DB::table('signal_join_throttles')->where('share_hash', $hash)->value('consecutive_failures'));
        }
    }

    public function test_the_share_lock(): void
    {
        $this->openShare('ann');
        $fail = fn (int $address) => $this->message('eve', 'receiver', 'share_join', ['code' => 'WRONG'], [], "198.51.100.{$address}");
        DB::table('signal_join_attempts')->insert(array_fill(0, 17, [
            'share_hash' => $this->app->make(ProtectedHash::class)->share($this->share), 'address_hash' => str_repeat('0', 64),
            'attempted_at' => now('UTC')->format('Y-m-d H:i:s.u'), 'failed' => true,
        ]));
        $this->assertSame([403 => 2], $this->statuses($this->together(array_map($fail, range(1, 2)))));
        $this->assertNull($this->share()->locked_at);

        $this->assertSame([403 => 5], $this->statuses($this->together(array_map($fail, range(3, 7)))));
        $this->assertNotNull($this->share()->locked_at);
        $this->assertSame(1, DB::table('signal_messages')->where('body', 'like', '%share_locked%')->count());
    }

    public function test_stream_openings(): void
    {
        $this->openPair();
        DB::table('signal_sessions')->where('id', $this->sessionOf('receiver'))->update([
            'stream_openings' => 7, 'opening_window_at' => now('UTC')->format('Y-m-d H:i:s.u'),
        ]);
        $streams = $this->together(array_fill(0, 6, $this->connection('stream', 'bob', 'receiver')));
        $this->waitFor(fn () => count(array_filter($streams, fn (WorkerProcess $stream) => $stream->status() !== null)) === 6);

        $counts = array_count_values(array_map(fn (WorkerProcess $stream) => $stream->status(), $streams));
        $this->assertSame([3, 3], [$counts[200] ?? 0, $counts[429] ?? 0]);
        $this->assertSame(10, DB::table('signal_sessions')->where('id', $this->sessionOf('receiver'))->value('stream_openings'));
        array_map(fn (WorkerProcess $stream) => $stream->kill(), $streams);
    }

    /** One place is left, and a stream, a poll and a join on different shares all want it. */
    public function test_the_last_session_place_goes_to_one_of_a_stream_a_poll_and_a_join(): void
    {
        for ($round = 0; $round < 5; $round++) {
            $zed = "zed{$round}";
            foreach (range(1, 2) as $_) {
                $this->share = (string) Str::uuid();
                $this->openShare($zed);
            }
            $jobs = [];
            foreach (['stream', 'poll'] as $method) {
                $this->share = (string) Str::uuid();
                $this->here($this->message($zed, 'sender', 'share_created'))->assertOk();
                $jobs[] = $this->connection($method, $zed, 'sender');
            }
            $this->share = (string) Str::uuid();
            $jobs[] = $this->message($zed, 'receiver', 'share_join', ['code' => $this->openShare("ann{$round}")]);

            $workers = $this->together($jobs);
            $this->waitFor(fn () => count(array_filter($workers, fn (WorkerProcess $worker) => $worker->status() !== null)) === 3, 10);
            $statuses = array_map(fn (WorkerProcess $worker) => $worker->status(), $workers);
            sort($statuses);
            $this->assertSame([200, 429, 429], $statuses);
            array_map(fn (WorkerProcess $worker) => $worker->kill(), $workers);
            DB::table('signal_connections')->delete();

            $this->assertSame(3, DB::table('signal_sessions as s')->where('s.status', 'active')
                ->where('s.principal_id', DB::table('signal_principals')->where('identity_hash', $this->app->make(ProtectedHash::class)->identity('https://issuer.test', $zed))->value('id'))->count());
        }
    }
}
