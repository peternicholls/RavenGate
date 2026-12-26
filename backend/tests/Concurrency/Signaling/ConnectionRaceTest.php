<?php

namespace Tests\Concurrency\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Concurrency\WorkerProcess;
use Tests\Support\Peer;

class ConnectionRaceTest extends SignalingConcurrencyTestCase
{
    private function current(): int
    {
        return DB::table('signal_connections')->where('status', 'current')->count();
    }

    private function sessionPosition(string $role): int
    {
        return (int) DB::table('signal_sessions as s')->join('signal_participants as p', 'p.id', '=', 's.participant_id')
            ->where('p.share_id', $this->share)->where('p.role', $role)->where('s.status', 'active')->value('s.last_position');
    }

    /** Marks everything so far as sent and applied, as for a client that is up to date. */
    private function upToDate(): void
    {
        DB::table('signal_sessions')->where('status', 'active')->update(['sent_position' => DB::raw('last_position'), 'applied_position' => DB::raw('last_position')]);
    }

    public function test_six_streams_opened_together_leave_one(): void
    {
        $this->openPair();
        $this->upToDate();
        $header = ['Last-Event-ID' => (string) $this->sessionPosition('receiver')];

        for ($round = 0; $round < 3; $round++) {
            DB::table('signal_sessions')->update(['stream_openings' => 0]);
            $streams = $this->together(array_fill(0, 6, $this->connection('stream', 'bob', 'receiver', $header)));
            $open = fn () => array_filter($streams, fn (WorkerProcess $stream) => $stream->poll());
            $this->waitFor(fn () => count($open()) === 1, 3);
            $this->assertSame(1, $this->current());

            usleep(500_000);
            $this->assertCount(1, $open(), 'The last stream must stay open.');
            foreach ($streams as $stream) {
                if ($stream->finishedAt !== null) {
                    $this->assertSame(200, $stream->status());
                    $this->assertSame(['replaced'], Peer::types(Peer::events($stream->body())));
                    $this->assertLessThan(1.5, $stream->finishedAt - $stream->startedAt);
                }
            }
            array_map(fn (WorkerProcess $stream) => $stream->kill(), $streams);
            DB::table('signal_connections')->delete();
        }
    }

    public function test_a_new_stream_replaces_a_waiting_poll(): void
    {
        $this->openPair();
        $this->upToDate();
        $header = ['Last-Event-ID' => (string) $this->sessionPosition('receiver')];
        $poll = $this->start($this->connection('poll', 'bob', 'receiver', $header));
        $this->waitFor(fn () => $this->current() === 1);

        $stream = $this->start($this->connection('stream', 'bob', 'receiver', $header));
        $poll->finish(2);
        $this->assertSame('already_connected', $poll->json()['reason']);
        $this->assertSame([], $poll->json()['items']);
        $this->assertTrue($stream->poll());
        $this->assertSame(1, $this->current());
    }

    public function test_an_extra_tabs_poll_does_not_disturb_unfinished_setup(): void
    {
        $this->openPair();
        $this->here($this->message('ann', 'sender', 'sdp_offer', ['negotiation' => 1, 'sdp' => 'x']))->assertOk();
        $this->upToDate();
        $stream = $this->start($this->connection('stream', 'ann', 'sender', ['Last-Event-ID' => (string) $this->sessionPosition('sender')]));
        $this->waitFor(fn () => $this->current() === 1);

        foreach ($this->together(array_fill(0, 4, $this->connection('poll', 'ann', 'sender'))) as $poll) {
            $answer = $poll->finish()->json();
            $this->assertSame('already_connected', $answer['reason']);
            $this->assertSame(['resync'], Peer::types($answer['items']));
        }
        $this->assertSame(1, (int) $this->share()->negotiation);
        $this->assertTrue($stream->poll());
        $this->assertSame([], Peer::events($stream->body()));
    }

    public function test_reconnecting_timing_out_and_approving_together_leave_one_receiver_at_most(): void
    {
        for ($round = 0; $round < 6; $round++) {
            $this->share = (string) Str::uuid();
            [$ann, $bob, $cat] = ["ann{$round}", "bob{$round}", "cat{$round}"];
            $code = $this->openShare($ann);
            $request = $this->joinShare($bob, $code);
            $this->here($this->message($ann, 'sender', 'share_approved', ['request_id' => $request]))->assertOk();
            $other = $this->joinShare($cat, $code);

            // Bob's two minutes run out within a few milliseconds of the release.
            $due = now('UTC')->subSeconds(120)->addMilliseconds(250 + 10 * $round)->format('Y-m-d H:i:s.u');
            DB::table('signal_sessions as s')->join('signal_participants as p', 'p.id', '=', 's.participant_id')->where('p.request_id', $request)->update(['last_contact_at' => $due]);

            $workers = $this->together([
                $this->message($bob, 'receiver', 'ping'),
                $this->message($ann, 'sender', 'share_approved', ['request_id' => $other]),
                $this->message($ann, 'sender', 'ping'),
                $this->message($cat, 'receiver', 'ping'),
            ]);
            [$returned, $approval] = array_map(fn ($worker) => $worker->finish()->status(), array_slice($workers, 0, 2));

            $approved = DB::table('signal_participants')->where('share_id', $this->share)->where('request_status', 'approved')->pluck('request_id')->all();
            $this->assertLessThanOrEqual(1, count($approved));
            // The new approval succeeds only if the first receiver's place really ended.
            if ($approval === 200) {
                $this->assertSame([$other], $approved);
                $this->assertSame(409, $returned);
            } elseif ($approved !== []) {
                $this->assertSame([$request], $approved);
            }
            $participant = $approved === [] ? null : DB::table('signal_participants')->where('request_id', $approved[0])->value('id');
            $this->assertEquals($participant, $this->share()->approved_participant_id);
        }
    }

    public function test_both_peers_recovering_together_start_one_attempt(): void
    {
        for ($round = 0; $round < 5; $round++) {
            $this->share = (string) Str::uuid();
            [$ann, $bob] = ["ann{$round}", "bob{$round}"];
            $this->openPair($ann, $bob);
            $this->here($this->message($ann, 'sender', 'sdp_offer', ['negotiation' => 1, 'sdp' => 'one']))->assertOk();
            $this->here($this->message($bob, 'receiver', 'sdp_answer', ['negotiation' => 1, 'sdp' => 'one']))->assertOk();
            $this->upToDate();

            $polls = $this->together([$this->connection('poll', $ann, 'sender'), $this->connection('poll', $bob, 'receiver')]);
            foreach ($polls as $poll) {
                $items = $poll->finish()->json()['items'];
                $this->assertSame('resync', $items[0]['body']['type']);
                $this->assertSame(2, $items[0]['body']['state']['negotiation']);
            }
            $this->assertSame(2, (int) $this->share()->negotiation);

            $offers = $this->together(array_fill(0, 2, $this->message($ann, 'sender', 'sdp_offer', ['negotiation' => 2, 'sdp' => 'two'])));
            array_map(fn ($offer) => $offer->finish(), $offers);
            $this->assertSame(1, DB::table('signal_messages')->where('share_id', $this->share)->where('negotiation', 2)->count());
        }
    }
}
