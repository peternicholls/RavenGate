<?php

namespace Tests\Concurrency\Signaling;

use App\Models\Signaling\Share;
use App\Signaling\ProtectedHash;
use App\Signaling\TransferGate;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SasRaceTest extends SignalingConcurrencyTestCase
{
    private function setupAttempt(string $sender, string $receiver): void
    {
        $this->openPair($sender, $receiver);
        $this->here($this->message($sender, 'sender', 'sdp_offer', ['negotiation' => 1, 'sdp' => 'offer']))->assertOk();
        $this->here($this->message($receiver, 'receiver', 'sdp_answer', ['negotiation' => 1, 'sdp' => 'answer']))->assertOk();
    }

    public function test_simultaneous_negative_reports_count_one_distinct_attempt(): void
    {
        for ($round = 0; $round < 5; $round++) {
            $this->share = (string) Str::uuid();
            $sender = "sender{$round}";
            $receiver = "receiver{$round}";
            $this->setupAttempt($sender, $receiver);
            DB::table('signal_shares')->where('id', $this->share)->update(['sas_failures' => 2]);
            $payload = ['negotiation' => 1, 'confirmed' => false];
            $workers = $this->together([
                $this->message($sender, 'sender', 'sas_confirm', $payload),
                $this->message($receiver, 'receiver', 'sas_confirm', $payload),
            ]);
            foreach ($workers as $worker) {
                $this->assertSame(200, $worker->finish()->status());
            }
            $share = $this->share();
            $this->assertSame(3, (int) $share->sas_failures);
            $this->assertSame(2, (int) $share->negotiation);
            $this->assertNull($share->approved_participant_id);
            $this->assertNotNull($share->locked_at);
            $this->assertSame(1, DB::table('signal_events')->where('event', 'sas_mismatch')
                ->where('share_hash', app(ProtectedHash::class)->share($this->share))->count());
        }
    }

    public function test_simultaneous_completion_ends_sessions_once(): void
    {
        $this->setupAttempt('ann', 'bob');
        foreach ([['ann', 'sender'], ['bob', 'receiver']] as [$subject, $role]) {
            $this->here($this->message($subject, $role, 'sas_confirm', ['negotiation' => 1, 'confirmed' => true]))->assertOk();
        }
        $this->assertTrue(app(TransferGate::class)->open(Share::query()->findOrFail($this->share)));
        $job = fn () => $this->job('POST', 'messages', $this->token('bob', 'receiver'),
            ['Raven-Negotiation' => '1'], $this->envelope('transfer_complete'));
        $workers = $this->together([$job(), $job()]);
        $duplicates = [];
        foreach ($workers as $worker) {
            $this->assertSame(200, $worker->finish()->status());
            $duplicates[] = $worker->json()['duplicate'];
        }
        sort($duplicates);
        $this->assertSame([false, true], $duplicates);
        $this->assertSame('closed', $this->share()->status);
        $this->assertSame(0, DB::table('signal_sessions')->where('status', 'active')->count());
    }
}
