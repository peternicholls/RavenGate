<?php

namespace Tests\Concurrency\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SteppingBackRaceTest extends SignalingConcurrencyTestCase
{
    private function report(string $subject, string $role, string $state): array
    {
        return $this->job('POST', 'messages', $this->token($subject, $role), ['Raven-Direct' => $state, 'Raven-Negotiation' => '1'], $this->envelope('ping'));
    }

    /** Creates a pair who have confirmed the first attempt, read everything and stepped back. */
    private function stepBack(string $ann, string $bob): void
    {
        $this->openPair($ann, $bob);
        foreach ([[$ann, 'sender', 'sdp_offer', ['sdp' => 'x']], [$bob, 'receiver', 'sdp_answer', ['sdp' => 'x']],
            [$ann, 'sender', 'sas_confirm', ['confirmed' => true]], [$bob, 'receiver', 'sas_confirm', ['confirmed' => true]]] as [$subject, $role, $type, $payload]) {
            $this->here($this->message($subject, $role, $type, ['negotiation' => 1] + $payload))->assertOk();
        }
        foreach ([[$ann, 'sender'], [$bob, 'receiver']] as [$subject, $role]) {
            $items = $this->here($this->connection('poll', $subject, $role, ['Last-Event-ID' => '0']))->assertOk()->json('items');
            $this->assertNotSame([], $items);
            $this->here($this->report($subject, $role, 'connected'))->assertOk()->assertJsonPath('result.direct', true);
        }
    }

    private function assertOneNewAttempt(): void
    {
        $this->assertSame(2, (int) $this->share()->negotiation);
        $this->assertNotNull($this->share()->approved_participant_id);
        $restarts = DB::table('signal_messages')->where('share_id', $this->share)->where('kind', 'control')->pluck('body')
            ->filter(fn (string $body) => json_decode($body)->type === 'restart');
        $this->assertCount(2, $restarts);
    }

    public function test_both_peers_reporting_a_loss_together_start_one_attempt(): void
    {
        for ($round = 0; $round < 8; $round++) {
            $this->share = (string) Str::uuid();
            $this->stepBack("ann{$round}", "bob{$round}");
            foreach ($this->together([$this->report("ann{$round}", 'sender', 'lost'), $this->report("bob{$round}", 'receiver', 'lost')]) as $worker) {
                $response = $worker->finish();
                $this->assertSame(200, $response->status());
                $this->assertFalse($response->json()['result']['direct']);
            }
            $this->assertOneNewAttempt();
        }
    }

    public function test_a_reported_loss_and_a_reload_together_start_one_attempt(): void
    {
        for ($round = 0; $round < 8; $round++) {
            $this->share = (string) Str::uuid();
            $this->stepBack("ann{$round}", "bob{$round}");
            // A reloaded page has no position.
            $workers = $this->together([$this->connection('poll', "ann{$round}", 'sender'), $this->report("bob{$round}", 'receiver', 'lost')]);
            foreach ($workers as $worker) {
                $this->assertSame(200, $worker->finish()->status());
            }
            $this->assertOneNewAttempt();
        }
    }
}
