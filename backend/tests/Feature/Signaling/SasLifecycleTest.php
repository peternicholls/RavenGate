<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;
use Tests\Support\Peer;

class SasLifecycleTest extends SignalingTestCase
{
    private function exchange(Peer $sender, Peer $receiver, int $attempt): void
    {
        $sender->send('sdp_offer', ['negotiation' => $attempt, 'sdp' => 'offer'])->assertOk();
        $receiver->send('sdp_answer', ['negotiation' => $attempt, 'sdp' => 'answer'])->assertOk();
    }

    public function test_a_mismatch_invalidates_approval_and_bilateral_reports_count_once(): void
    {
        [$sender, $receiver] = $this->pair();
        $this->exchange($sender, $receiver, 1);
        $sender->send('sas_confirm', ['negotiation' => 1, 'confirmed' => false])->assertOk()
            ->assertJson(['result' => ['trustFailed' => true, 'locked' => false]]);
        $receiver->send('sas_confirm', ['negotiation' => 1, 'confirmed' => false])->assertOk()
            ->assertJson(['duplicate' => true]);
        $share = DB::table('signal_shares')->where('id', $this->share)->first();
        $this->assertSame(1, (int) $share->sas_failures);
        $this->assertSame(2, (int) $share->negotiation);
        $this->assertNull($share->approved_participant_id);
        $items = $sender->receive();
        $this->assertContains('trust_failed', Peer::types($items));
        $this->assertContains('share_request', Peer::types($items));
        $request = DB::table('signal_participants')->where('share_id', $this->share)->where('role', 'receiver')->first()->request_id;
        $this->assertNotSame($receiver->requestId, $request);
        $this->assertRefused($sender->send('sdp_offer', ['negotiation' => 2, 'sdp' => 'early']), 'state_conflict', ['reason' => 'not_ready']);
        $sender->send('share_approved', ['request_id' => $request])->assertOk();
        $this->exchange($sender, $receiver, 2);
        $receiver->send('sas_confirm', ['negotiation' => 2, 'confirmed' => true])->assertOk();
        $sender->send('sas_confirm', ['negotiation' => 2, 'confirmed' => true])->assertOk();
        $this->assertSame(1, (int) DB::table('signal_shares')->where('id', $this->share)->value('sas_failures'));
    }

    public function test_the_third_distinct_mismatch_locks_until_explicit_unlock(): void
    {
        [$sender, $receiver] = $this->pair();
        for ($attempt = 1; $attempt <= 3; $attempt++) {
            $this->exchange($sender, $receiver, $attempt);
            $receiver->send('sas_confirm', ['negotiation' => $attempt, 'confirmed' => false])->assertOk();
            $sender->send('sas_confirm', ['negotiation' => $attempt, 'confirmed' => false])->assertOk()->assertJson(['duplicate' => true]);
            $request = DB::table('signal_participants')->where('share_id', $this->share)->where('role', 'receiver')->value('request_id');
            if ($attempt < 3) {
                $sender->send('share_approved', ['request_id' => $request])->assertOk();
            }
        }
        $share = DB::table('signal_shares')->where('id', $this->share)->first();
        $this->assertSame(3, (int) $share->sas_failures);
        $this->assertNotNull($share->locked_at);
        $sender->claims = ['authenticated_at' => $this->nowMs() + 1000];
        $this->assertRefused($sender->send('share_approved', ['request_id' => $request]), 'state_conflict', ['reason' => 'not_ready']);
        $this->assertNotNull(DB::table('signal_shares')->where('id', $this->share)->value('locked_at'));
    }

    public function test_silence_expires_the_comparison_without_counting_a_mismatch(): void
    {
        [$sender, $receiver] = $this->pair();
        $this->exchange($sender, $receiver, 1);
        $this->clock->advance(config('signaling.protocol.times.sas_wait_ms') + 1);
        DB::table('signal_sessions')->update(['present_until' => $this->clock->now()->addMinutes(2)->format('Y-m-d H:i:s.u')]);
        $sender->send('ping')->assertOk();
        $share = DB::table('signal_shares')->where('id', $this->share)->first();
        $this->assertSame(0, (int) $share->sas_failures);
        $this->assertSame(2, (int) $share->negotiation);
        $this->assertNull($share->approved_participant_id);
        $this->assertSame(1, DB::table('signal_events')->where('event', 'sas_timeout')->count());
    }

    public function test_sender_cannot_join_their_own_share(): void
    {
        $sender = $this->sender('ann');
        $code = $this->open($sender);
        $receiver = $this->peer('ann', 'receiver');
        $this->assertRefused($receiver->send('share_join', ['code' => $code]), 'access_denied');
        $this->assertSame(1, DB::table('signal_participants')->where('share_id', $this->share)->count());
    }

    public function test_completion_closes_the_share_and_invalidates_the_code(): void
    {
        [$sender, $receiver] = $this->pair();
        $this->exchange($sender, $receiver, 1);
        $sender->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
        $receiver->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
        $this->artisan('signal:test-transfer', ['share' => $this->share])->assertSuccessful();
        $receiver->send('transfer_complete', [], ['Raven-Negotiation' => '1'])->assertOk();
        $share = DB::table('signal_shares')->where('id', $this->share)->first();
        $this->assertSame('closed', $share->status);
        $receiver->send('transfer_complete', [], ['Raven-Negotiation' => '1'])->assertOk()->assertJson(['duplicate' => true]);
        $this->assertRefused($this->peer('cat', 'receiver')->send('share_join', ['code' => 'anything']), 'access_denied');
    }
}
