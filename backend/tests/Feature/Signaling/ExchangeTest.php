<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\Peer;

class ExchangeTest extends SignalingTestCase
{
    public static function methods(): array
    {
        return [
            'both streaming' => ['stream', 'stream'],
            'both polling' => ['poll', 'poll'],
            'sender streams' => ['stream', 'poll'],
            'receiver streams' => ['poll', 'stream'],
        ];
    }

    #[DataProvider('methods')]
    public function test_every_message_type_reaches_only_its_recipient(string $annMethod, string $bobMethod): void
    {
        $ann = $this->sender();
        $created = $ann->send('share_created')->assertOk();
        $created->assertJson(['accepted' => true, 'duplicate' => false]);
        $this->assertNotEmpty($created->json('result.code'));

        $state = $ann->receive($annMethod);
        $this->assertSame(['state'], Peer::types($state));
        $this->assertSame('sender', $state[0]['body']['state']['role']);
        $this->assertSame([], $state[0]['body']['state']['pending_request_ids']);

        $bob = $this->join('bob', $created->json('result.code'));
        $request = $ann->receive($annMethod);
        $this->assertSame(['share_request'], Peer::types($request));
        $this->assertSame($bob->requestId, $request[0]['body']['payload']['request_id']);

        $approval = $ann->envelope('share_approved', ['request_id' => $bob->requestId]);
        $ann->sendRaw($approval)->assertOk();
        $received = $bob->receive($bobMethod);
        $this->assertSame(['state', 'share_approved'], Peer::types($received));
        $this->assertSame(json_decode($approval, true), $received[1]['body']);

        $steps = [
            [$ann, $bob, $bobMethod, 'sdp_offer', ['negotiation' => 1, 'sdp' => "v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n"]],
            [$bob, $ann, $annMethod, 'sdp_answer', ['negotiation' => 1, 'sdp' => "v=0\r\n"]],
            [$ann, $bob, $bobMethod, 'ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => 'a/b é']]]],
            [$bob, $ann, $annMethod, 'ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => 'c'], (object) []]]],
            [$ann, $bob, $bobMethod, 'sas_confirm', ['negotiation' => 1, 'confirmed' => true]],
            [$bob, $ann, $annMethod, 'sas_confirm', ['negotiation' => 1, 'confirmed' => true]],
        ];
        foreach ($steps as [$from, $to, $method, $type, $payload]) {
            $envelope = $from->envelope($type, $payload);
            $from->sendRaw($envelope)->assertOk();
            $items = $to->receive($method);
            $this->assertSame([$type], Peer::types($items));
            $this->assertSame(json_decode($envelope, true), $items[0]['body']);
        }

        $this->openGate();
        $bob->send('transfer_complete', [], ['Raven-Negotiation' => '1'])->assertOk();
        $this->assertSame(['transfer_complete'], Peer::types($ann->receive($annMethod)));

        foreach ([$ann, $bob] as $peer) {
            $this->assertSame('pong', $peer->send('ping')->assertOk()->json('result.pong.type'));
        }
        $this->assertSame([], $ann->receive($annMethod));
        $this->assertSame([], $bob->receive($bobMethod));
    }

    public function test_the_envelope_text_is_delivered_unchanged(): void
    {
        [$ann, $bob] = $this->pair();
        $compact = $ann->envelope('sdp_offer', ['negotiation' => 1, 'sdp' => "  \u{1F512} a\\/b \r\n "]);
        $text = str_replace('"payload":{', "\n\t\"payload\" : {\n", $compact);
        $ann->sendRaw($text)->assertOk();

        $this->assertStringContainsString($text, (string) $bob->connect('poll')->getContent());
        $this->assertSame(json_decode($text, true), $bob->receive('stream')[0]['body']);
    }

    public function test_each_type_is_refused_in_the_other_direction(): void
    {
        [$ann, $bob] = $this->pair();
        $id = ['request_id' => $bob->requestId];
        $connection = ['negotiation' => 1, 'sdp' => 'x'];

        $refused = [
            [$bob, 'share_created', []], [$ann, 'share_join', ['code' => 'x']], [$bob, 'share_approved', $id],
            [$bob, 'share_rejected', $id], [$bob, 'sdp_offer', $connection], [$ann, 'sdp_answer', $connection],
            [$ann, 'share_request', $id], [$bob, 'share_request', $id], [$ann, 'pong', []], [$bob, 'pong', []],
        ];
        foreach ($refused as [$peer, $type, $payload]) {
            $this->assertRefused($peer->send($type, $payload), 'access_denied');
        }
        $this->assertRefused($ann->send('transfer_complete', [], ['Raven-Negotiation' => '1']), 'access_denied');

        $this->assertSame([], $ann->receive());
        $this->assertSame([], $bob->receive());
    }

    public function test_a_message_for_another_share_is_refused(): void
    {
        $ann = $this->sender();
        $this->assertRefused($ann->send('share_created', [], [], ['share_id' => '7b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002']), 'access_denied');
        $this->assertSame(0, DB::table('signal_shares')->count());
    }

    public function test_the_order_of_setup_messages_is_enforced(): void
    {
        [$ann, $bob] = $this->pair();
        $early = fn ($response) => $this->assertRefused($response, 'state_conflict', ['reason' => 'not_ready']);

        $early($bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x']));
        $early($ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => 'x']]]));
        $early($ann->send('sdp_offer', ['negotiation' => 2, 'sdp' => 'x']));
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->assertRefused($ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'y']), 'state_conflict', ['reason' => 'already_sent']);
        $early($ann->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true]));
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->assertRefused($bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'y']), 'state_conflict', ['reason' => 'already_sent']);
    }

    public function test_a_sender_must_connect_before_sending(): void
    {
        $ann = $this->sender();
        $ann->send('share_created')->assertOk();
        $this->assertRefused($ann->send('ping'), 'state_conflict', ['reason' => 'no_session']);
    }

    private function confirmBoth(Peer $ann, Peer $bob): void
    {
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $ann->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
        $bob->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
    }

    private function openGate(): void
    {
        $this->artisan('signal:test-transfer', ['share' => $this->share])->assertSuccessful();
    }

    public function test_completion_is_accepted_once_while_the_gate_is_open(): void
    {
        [$ann, $bob] = $this->pair();
        $complete = fn (string $attempt = '1') => $bob->send('transfer_complete', [], ['Raven-Negotiation' => $attempt]);
        $early = fn ($response) => $this->assertRefused($response, 'state_conflict', ['reason' => 'not_ready']);

        $early($complete());
        $this->artisan('signal:test-transfer', ['share' => $this->share])->assertFailed();
        $this->confirmBoth($ann, $bob);
        $early($complete());
        $this->openGate();
        $this->assertRefused($bob->send('transfer_complete'), 'malformed');
        $this->assertRefused($complete('one'), 'malformed');
        $early($complete('2'));

        $complete()->assertOk()->assertJson(['duplicate' => false]);
        $complete()->assertOk()->assertJson(['duplicate' => true]);
        $this->assertSame(1, count(array_keys(Peer::types($ann->receive()), 'transfer_complete')));
        $complete()->assertOk()->assertJson(['duplicate' => true]);
        $this->assertSame([], $ann->receive());
    }

    public function test_completion_for_an_earlier_attempt_is_refused(): void
    {
        [$ann, $bob] = $this->pair();
        $this->confirmBoth($ann, $bob);
        $this->openGate();
        DB::table('signal_shares')->update(['negotiation' => 2]);

        $this->assertRefused($bob->send('transfer_complete', [], ['Raven-Negotiation' => '1']), 'state_conflict', ['reason' => 'old_negotiation']);
        $this->assertRefused($bob->send('transfer_complete', [], ['Raven-Negotiation' => '2']), 'state_conflict', ['reason' => 'not_ready']);
    }

    public function test_the_gate_command_refuses_other_environments(): void
    {
        [$ann, $bob] = $this->pair();
        $this->confirmBoth($ann, $bob);

        foreach (['production', 'local', 'staging'] as $environment) {
            $this->app['env'] = $environment;
            $this->artisan('signal:test-transfer', ['share' => $this->share])->assertFailed();
        }
        $this->app['env'] = 'testing';
        config(['signaling.test_principals.enabled' => false]);
        $this->artisan('signal:test-transfer', ['share' => $this->share])->assertFailed();
        $this->assertNull(DB::table('signal_shares')->value('active_transfer_negotiation'));
    }
}
