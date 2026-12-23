<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\Peer;

class IsolationTest extends SignalingTestCase
{
    /** Every kind of request that a person can make about a share. */
    private function attempts(Peer $peer): array
    {
        $id = (string) Str::uuid();
        $messages = $peer->role === 'sender'
            ? [['share_approved', ['request_id' => $id]], ['share_rejected', ['request_id' => $id]], ['sdp_offer', ['negotiation' => 1, 'sdp' => 'x']], ['ping', []]]
            : [['share_join', ['code' => 'WRONG']], ['sdp_answer', ['negotiation' => 1, 'sdp' => 'x']], ['ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 1]]]], ['sas_confirm', ['negotiation' => 1, 'confirmed' => true]], ['transfer_complete', []], ['ping', []]];

        return [
            ...array_map(fn (array $message) => $peer->send($message[0], $message[1], ['Raven-Negotiation' => '1']), $messages),
            $peer->connect('poll'),
            $peer->connect('stream'),
            $peer->leave(),
        ];
    }

    public function test_an_unknown_share_and_someone_elses_share_look_the_same(): void
    {
        $this->pair();
        $before = $this->snapshot();
        $describe = fn (TestResponse $response) => [
            $response->status(), $response->getContent(), array_diff_key($response->baseResponse->headers->all(), ['date' => true]),
        ];

        foreach (['sender', 'receiver'] as $role) {
            $known = array_map($describe, $this->attempts($this->peer('eve', $role)));
            $unknown = array_map($describe, $this->attempts($this->peer('eve', $role, (string) Str::uuid())));
            $this->assertSame($unknown, $known, $role);
            foreach ($known as [$status, $body]) {
                $this->assertSame([403, 'access_denied'], [$status, json_decode($body)->error->category]);
            }
        }
        $this->assertSame($before, $this->snapshot());
    }

    public function test_someone_cannot_create_a_share_that_exists(): void
    {
        $this->pair();
        $before = $this->snapshot();
        $this->assertRefused($this->sender('eve')->send('share_created'), 'access_denied');
        $this->assertSame($before, $this->snapshot());
    }

    public function test_a_member_cannot_reach_another_share(): void
    {
        [$ann] = $this->pair();
        $other = (string) Str::uuid();
        [$dan, $eve] = $this->pair('dan', 'eve', $other);
        $before = $this->snapshot();

        // Ann's own principal, with the other share named in the message or header.
        $this->assertRefused($ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'], [], ['share_id' => $other]), 'access_denied');
        foreach ([['GET', 'poll'], ['GET', 'stream'], ['POST', 'leave']] as [$method, $path]) {
            $this->assertRefused($this->request($method, "/signal/{$path}", $this->token('ann', 'sender'), ['Raven-Share' => $other]), 'access_denied');
        }
        // A principal for the other share does not make her a member of it.
        $this->assertRefused($this->sender('ann', $other)->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']), 'access_denied');
        // Nor can she decide a request that belongs to another share.
        $this->assertRefused($ann->send('share_rejected', ['request_id' => $eve->requestId]), 'state_conflict', ['reason' => 'not_pending']);
        $this->assertSame($before, $this->snapshot());

        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'for bob'])->assertOk();
        $this->assertSame([], $eve->receive());
        $this->assertSame([], $dan->receive());
    }

    public function test_one_person_in_two_roles_receives_only_what_each_role_should(): void
    {
        [$ann, $bob] = $this->pair();
        $this->assertRefused($this->sender('bob')->connect('poll'), 'access_denied');
        $this->assertRefused($this->peer('ann', 'receiver')->connect('poll'), 'access_denied');
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->assertSame([], $ann->receive());
        $this->assertSame(['sdp_offer'], Peer::types($bob->receive()));
    }

    public function test_sender_timestamps_do_not_affect_order(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'], [], ['timestamp' => 9_000])->assertOk();
        foreach ([8_000, 7_000, 0, 6_000] as $timestamp) {
            $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 1]]], [], ['timestamp' => $timestamp])->assertOk();
        }
        $this->assertSame([9_000, 8_000, 7_000, 0, 6_000], array_map(fn (array $item) => $item['body']['timestamp'], $bob->receive()));
    }

    public function test_reusing_an_identifier_keeps_the_first_message(): void
    {
        [$ann, $bob] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $id = ['msg_id' => (string) Str::uuid()];
        $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 'first']]], [], $id)->assertOk()->assertJson(['duplicate' => false]);
        $before = $this->snapshot();

        $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 'second']]], [], $id)->assertOk()->assertJson(['duplicate' => true]);
        $ann->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true], [], ['msg_id' => strtoupper($id['msg_id'])])->assertOk()->assertJson(['duplicate' => true]);
        $this->assertSame($before, $this->snapshot());

        $items = $bob->receive();
        $this->assertSame(['sdp_offer', 'ice_candidate'], Peer::types($items));
        $this->assertSame('first', $items[1]['body']['payload']['candidates'][0]['c']);
    }

    public function test_two_people_may_use_the_same_identifier(): void
    {
        [$ann, $bob] = $this->pair();
        $id = ['msg_id' => (string) Str::uuid()];
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'], [], $id)->assertOk()->assertJson(['duplicate' => false]);
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'], [], $id)->assertOk()->assertJson(['duplicate' => false]);
        $this->assertSame(['sdp_offer'], Peer::types($bob->receive()));
        $this->assertSame(['sdp_answer'], Peer::types($ann->receive()));
        $this->assertSame(2, DB::table('signal_message_ids')->where('msg_id', $id['msg_id'])->count());
    }
}
