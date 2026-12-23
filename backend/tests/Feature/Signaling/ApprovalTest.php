<?php

namespace Tests\Feature\Signaling;

use App\Signaling\ProtectedHash;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\Peer;

class ApprovalTest extends SignalingTestCase
{
    public function test_a_connected_receiver_learns_the_decision(): void
    {
        foreach (['stream', 'poll'] as $method) {
            foreach (['share_approved', 'share_rejected'] as $decision) {
                $this->share = (string) Str::uuid();
                $ann = $this->sender("ann-{$method}-{$decision}");
                $bob = $this->join("bob-{$method}-{$decision}", $this->open($ann));
                $bob->receive();
                $this->clock->after(1_000, fn () => $ann->send($decision, ['request_id' => $bob->requestId])->assertOk());

                $items = $bob->receive($method);
                $this->assertSame($decision, $items[0]['body']['type']);
                $this->assertSame($bob->requestId, $items[0]['body']['payload']['request_id']);
                if ($decision === 'share_rejected') {
                    $end = $method === 'poll' ? $bob->receive() : array_slice($items, 1);
                    $this->assertSame(['type' => 'session_ended', 'reason' => 'rejected'], $end[0]['body']);
                }
            }
        }
    }

    public function test_a_receiver_who_connects_afterwards_learns_the_decision(): void
    {
        $ann = $this->sender();
        $code = $this->open($ann);
        $bob = $this->join('bob', $code);
        $cat = $this->join('cat', $code);
        $ann->send('share_rejected', ['request_id' => $bob->requestId])->assertOk();
        $ann->send('share_approved', ['request_id' => $cat->requestId])->assertOk();

        $rejected = $bob->receive();
        $this->assertSame(['share_rejected', 'session_ended'], Peer::types($rejected));
        $this->assertSame('rejected', $rejected[1]['body']['reason']);
        $this->assertSame(['state', 'share_approved'], Peer::types($cat->receive('stream')));
    }

    public function test_approving_one_receiver_rejects_the_others(): void
    {
        $ann = $this->sender();
        $code = $this->open($ann);
        [$bob, $cat, $dan] = array_map(fn ($name) => $this->join($name, $code), ['bob', 'cat', 'dan']);
        $ann->send('share_approved', ['request_id' => $cat->requestId])->assertOk();

        foreach ([$bob, $dan] as $other) {
            $items = $other->receive('stream');
            $this->assertSame(['share_rejected', 'session_ended'], Peer::types($items));
            $this->assertSame($other->requestId, $items[0]['body']['payload']['request_id']);
            $this->assertSame('superseded', $items[1]['body']['reason']);
        }
    }

    public function test_a_second_approval_leaves_the_first_pair_undisturbed(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        // The code is known only to people the sender gave it to, so reuse the stored one.
        $code = $this->app->make(ProtectedHash::class)->code($this->share, 'SECONDCODE');
        DB::table('signal_shares')->update(['code_hash' => $code]);
        $cat = $this->join('cat', 'SECONDCODE');

        $this->assertRefused($ann->send('share_approved', ['request_id' => $cat->requestId]), 'state_conflict', ['reason' => 'already_approved']);
        $this->assertSame(['sdp_offer'], Peer::types($bob->receive()));
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'y'])->assertOk();
        $this->assertSame(['share_request', 'sdp_answer'], Peer::types($ann->receive()));
        $this->assertSame(['state'], Peer::types($cat->receive()));
    }

    public function test_an_unapproved_receiver_cannot_exchange_connection_messages(): void
    {
        [$ann] = $this->pair();
        $code = $this->app->make(ProtectedHash::class)->code($this->share, 'SECONDCODE');
        DB::table('signal_shares')->update(['code_hash' => $code]);
        $cat = $this->join('cat', 'SECONDCODE');
        $ann->receive();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'secret'])->assertOk();

        foreach ([
            ['sdp_answer', ['negotiation' => 1, 'sdp' => 'x']],
            ['ice_candidate', ['negotiation' => 1, 'candidates' => [['candidate' => 'x']]]],
            ['sas_confirm', ['negotiation' => 1, 'confirmed' => true]],
        ] as [$type, $payload]) {
            $this->assertRefused($cat->send($type, $payload), 'access_denied');
        }
        $this->assertRefused($cat->send('transfer_complete', [], ['Raven-Negotiation' => '1']), 'access_denied');
        $this->assertSame(['state'], Peer::types($cat->receive()));
        $this->assertSame([], $ann->receive());

        $stranger = $this->peer('eve', 'receiver');
        $this->assertRefused($stranger->connect('stream'), 'access_denied');
        $this->assertRefused($stranger->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x']), 'access_denied');
    }

    public function test_a_request_made_while_the_sender_is_away_is_shown_later(): void
    {
        $ann = $this->sender();
        $bob = $this->join('bob', $ann->send('share_created')->json('result.code'));

        $items = $ann->receive();
        $this->assertSame(['state'], Peer::types($items));
        $this->assertSame([$bob->requestId], $items[0]['body']['state']['pending_request_ids']);
        $ann->send('share_approved', ['request_id' => $bob->requestId])->assertOk();
        $this->assertContains('share_approved', Peer::types($bob->receive()));
    }

    public function test_a_decided_request_cannot_be_decided_again(): void
    {
        $ann = $this->sender();
        $bob = $this->join('bob', $this->open($ann));
        $ann->send('share_rejected', ['request_id' => $bob->requestId])->assertOk();
        foreach (['share_rejected', 'share_approved'] as $type) {
            $this->assertRefused($ann->send($type, ['request_id' => $bob->requestId]), 'state_conflict', ['reason' => 'not_pending']);
        }
    }

    public function test_a_wrong_code_is_refused(): void
    {
        $ann = $this->sender();
        $this->open($ann);
        $this->assertRefused($this->peer('bob', 'receiver')->send('share_join', ['code' => 'WRONG']), 'access_denied');
        $this->assertSame([], $ann->receive());
    }

    public function test_repeating_share_created_gives_a_new_code_only_before_anyone_joins(): void
    {
        $ann = $this->sender();
        $envelope = $ann->envelope('share_created');
        $first = $ann->sendRaw($envelope)->json('result.code');
        $repeat = $ann->sendRaw($envelope)->assertOk()->assertJson(['duplicate' => true]);
        $second = $repeat->json('result.code');
        $this->assertNotSame($first, $second);
        $this->assertRefused($this->peer('bob', 'receiver')->send('share_join', ['code' => $first]), 'access_denied');
        $this->join('bob', $second);

        $this->assertSame([], $ann->sendRaw($envelope)->assertOk()->assertJson(['duplicate' => true])->json('result'));
    }
}
