<?php

namespace Tests\Feature\Signaling;

use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route as Routes;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\Peer;

/**
 * Checks the running service against the contract, one probe for each documented item. An item
 * without a probe fails, so nothing can be added to the contract without being checked here.
 * ProtocolParityTest checks that shared/signaling-protocol.json matches the documents.
 */
class ContractTest extends SignalingTestCase
{
    /** Runs every probe on a new share, and requires exactly the documented names. */
    private function probeEach(array $documented, array $probes, callable $check): void
    {
        $this->assertEqualsCanonicalizing($documented, array_keys($probes));
        foreach ($probes as $name => $probe) {
            $this->share = (string) Str::uuid();
            $check($name, $probe());
            // Everyone goes away, so that earlier probes do not count towards the session limit.
            $this->clock->advance(config('signaling.protocol.times.reconnection_ms') + 1);
        }
    }

    private function offer(Peer $ann, int $negotiation = 1): TestResponse
    {
        return $ann->send('sdp_offer', ['negotiation' => $negotiation, 'sdp' => 'x']);
    }

    private function sessionOf(Peer $peer): object
    {
        return DB::table('signal_sessions as s')->join('signal_participants as p', 'p.id', '=', 's.participant_id')
            ->where('p.share_id', $peer->share)->where('p.role', $peer->role)->orderByDesc('s.id')->select('s.*')->first();
    }

    /** Checks the parts that every refusal has. */
    private function assertRefusalForm(TestResponse $response, string $category): array
    {
        $error = $this->assertRefused($response, $category)->json('error');
        $this->assertSame(['error'], array_keys($response->json()));
        $wait = $error['retry_after_ms'] ?? null;
        $this->assertSame($error['retryable'], $wait !== null, "{$category}: a retry time appears only when waiting can help");
        $this->assertSame($wait === null ? null : (string) (int) ceil($wait / 1000), $response->headers->get('Retry-After'));

        return $error;
    }

    public function test_the_endpoints_are_exactly_the_approved_list(): void
    {
        $approved = json_decode((string) file_get_contents(base_path('../specs/003-beta-launch/contracts/endpoints.json')), true)['endpoints'];
        $running = array_map(fn (Route $route) => implode('|', $route->methods()).' '.$route->uri(), iterator_to_array(Routes::getRoutes(), false));
        $this->assertEqualsCanonicalizing(array_map(fn (array $endpoint) => "{$endpoint['methods']} {$endpoint['uri']}", $approved), $running);
    }

    public function test_every_request_header_has_its_documented_effect(): void
    {
        $this->probeEach(array_values(config('signaling.protocol.headers')), [
            'Authorization' => function () {
                [$ann] = $this->pair();
                $this->assertRefused($this->request('GET', '/signal/poll', null, ['Raven-Share' => $ann->share]), 'unauthenticated');
            },
            'Raven-Share' => function () {
                [$ann] = $this->pair();
                $token = $this->token('ann', 'sender');
                $this->assertRefused($this->request('GET', '/signal/poll', $token), 'malformed');
                $this->assertRefused($this->request('GET', '/signal/poll', $token, ['Raven-Share' => (string) Str::uuid()]), 'access_denied');
                $this->request('GET', '/signal/poll', $token, ['Raven-Share' => $ann->share])->assertOk();
            },
            'Last-Event-ID' => function () {
                [$ann, $bob] = $this->pair();
                $this->offer($ann)->assertOk();
                $position = $bob->receive()[0]['position'];
                $this->assertSame([], $bob->connect('poll', ['Last-Event-ID' => (string) $position])->assertOk()->json('items'));
                $this->assertSame($position, $this->sessionOf($bob)->applied_position);
            },
            'Raven-Applied' => function () {
                [$ann, $bob] = $this->pair();
                $this->offer($ann)->assertOk();
                $position = $bob->receive()[0]['position'];
                $this->assertLessThan($position, $this->sessionOf($bob)->applied_position);
                $bob->send('ping', [], ['Raven-Applied' => (string) $position])->assertOk();
                $this->assertSame($position, $this->sessionOf($bob)->applied_position);
            },
            'Raven-Resync' => function () {
                [, $bob] = $this->pair();
                $this->assertSame('resync', Peer::types($bob->receive('poll', ['Raven-Resync' => '1']))[0]);
            },
            'Raven-Claim' => function () {
                [, $bob] = $this->pair();
                $this->clock->after(1_000, function () use ($bob) {
                    $late = $bob->connect('stream', ['Raven-Claim' => str_repeat('a', 32)])->streamedContent();
                    $this->assertSame(['replaced'], Peer::types(Peer::events($late)));
                });
                $this->assertSame([], $bob->receive('stream'));
            },
            'Raven-Leave-Reason' => function () {
                foreach (['user' => 'left', 'recovery_failed' => 'failed'] as $reason => $end) {
                    $this->share = (string) Str::uuid();
                    [, $bob] = $this->pair();
                    $bob->leave(['Raven-Leave-Reason' => $reason])->assertOk()->assertExactJson(['left' => true]);
                    $this->assertSame($end, $this->sessionOf($bob)->end_reason);
                }
            },
            'Raven-Negotiation' => function () {
                [, $bob] = $this->pair();
                $this->assertRefused($bob->send('transfer_complete'), 'malformed');
                $this->assertRefused($bob->send('transfer_complete', [], ['Raven-Negotiation' => '1']), 'state_conflict', ['reason' => 'not_ready']);
            },
            'Raven-Direct' => function () {
                [$ann, $bob] = $this->pair();
                $this->offer($ann)->assertOk();
                $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
                foreach ([$ann, $bob] as $peer) {
                    $peer->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
                }
                foreach (['connected' => true, 'lost' => false] as $state => $direct) {
                    $result = $ann->send('ping', [], ['Raven-Direct' => $state, 'Raven-Negotiation' => '1'])->assertOk()->json('result');
                    $this->assertSame(['pong', 'direct', 'waiting', 'replaced', 'next_ping_ms'], array_keys($result));
                    $this->assertSame($direct, $result['direct']);
                }
                $this->assertRefused($ann->send('ping', [], ['Raven-Direct' => 'connected']), 'malformed');
            },
        ], fn () => null);
    }

    public function test_every_refusal_category_has_its_documented_status_and_form(): void
    {
        $this->probeEach(array_keys(config('signaling.protocol.refusals')), [
            'malformed' => fn () => $this->sender()->sendRaw('{'),
            'unsupported_version' => fn () => $this->sender()->send('ping', [], [], ['version' => 2]),
            'unauthenticated' => fn () => $this->request('GET', '/signal/poll', null),
            'insecure_transport' => fn () => $this->call('GET', 'http://localhost/signal/poll'),
            'access_denied' => fn () => $this->sender()->connect('poll'),
            'state_conflict' => fn () => $this->pair()[1]->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x']),
            'share_ended' => function () {
                [$ann] = $this->pair();
                $this->clock->advance(86_400_001);

                return $ann->send('ping');
            },
            'oversized' => fn () => $this->sender()->sendRaw(str_repeat('x', 8193)),
            'limit_exceeded' => function () {
                [$ann] = $this->pair('una', 'udo');
                for ($sent = 0; $sent < 60 && ($response ?? null)?->status() !== 429; $sent++) {
                    $response = $ann->send('ping');
                }

                return $response->status() === 429 ? $response : $ann->send('ping');
            },
            'capacity' => function () {
                [$ann] = $this->pair();
                config(['signaling.reserved_workers' => config('signaling.workers')]);

                return $ann->connect('stream');
            },
        ], fn (string $category, TestResponse $response) => $this->assertRefusalForm($response, $category));
    }

    public function test_every_limit_says_whether_waiting_helps(): void
    {
        $limits = config('signaling.protocol.limit_names');

        $this->probeEach(array_keys($limits), [
            'messages' => function () {
                [$ann] = $this->pair('una', 'udo');
                for ($sent = 0; $sent <= 60; $sent++) {
                    $response = $ann->send('ping');
                }

                return $response;
            },
            'stream_openings' => function () {
                [, $bob] = $this->pair('uma', 'uri');
                for ($opened = 0; $opened < 10; $opened++) {
                    $bob->claims = ['session_expiry' => $this->nowMs() + 1_000];
                    $bob->connect('stream')->assertOk()->streamedContent();
                }
                $bob->claims = [];

                return $bob->connect('stream');
            },
            'join_attempts' => function () {
                $this->open($this->sender('una'));
                for ($attempt = 1; $attempt <= 5; $attempt++) {
                    $this->assertRefused($this->peer('eve', 'receiver')->send('share_join', ['code' => 'WRONGCODE']), 'access_denied');
                }

                return $this->peer('eve', 'receiver')->send('share_join', ['code' => 'WRONGCODE']);
            },
            'sessions' => function () {
                foreach (range(1, 3) as $_) {
                    $this->open($this->sender('max', (string) Str::uuid()));
                }
                $fourth = $this->sender('max');
                $fourth->send('share_created')->assertOk();

                return $fourth->connect('poll');
            },
            'shares' => function () {
                foreach (range(1, 10) as $_) {
                    $this->sender('inviter', (string) Str::uuid())->send('share_created')->assertOk();
                }

                return $this->sender('inviter')->send('share_created');
            },
            'candidates' => function () {
                [$ann] = $this->pair('una', 'udo');
                $this->offer($ann)->assertOk();
                DB::table('signal_participants')->where('share_id', $this->share)->update(['candidates_used' => 199]);

                return $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 1], ['c' => 2]]]);
            },
        ], function (string $limit, TestResponse $response) use ($limits) {
            $error = $this->assertRefusalForm($response, 'limit_exceeded');
            $this->assertSame([$limit, $limits[$limit]['retryable']], [$error['limit'], $error['retryable']]);
            $this->assertSame($limit === 'candidates' ? 1 : null, $error['remaining'] ?? null);
        });
    }

    public function test_every_state_conflict_gives_its_documented_reason(): void
    {
        $this->probeEach(config('signaling.protocol.state_conflict_reasons'), [
            'old_negotiation' => function () {
                [$ann, $bob] = $this->pair();
                $this->offer($ann)->assertOk();
                $ann->receive('poll', ['Raven-Resync' => '1']);

                return $bob->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true]);
            },
            'already_approved' => function () {
                $ann = $this->sender('una');
                $code = $this->open($ann);
                $first = $this->join('bea', $code);
                $ann->send('share_approved', ['request_id' => $first->requestId])->assertOk();

                return $ann->send('share_approved', ['request_id' => $this->join('cal', $code)->requestId]);
            },
            'not_pending' => function () {
                $ann = $this->sender('uma');
                $request = ['request_id' => $this->join('dan', $this->open($ann))->requestId];
                $ann->send('share_rejected', $request)->assertOk();

                return $ann->send('share_rejected', $request);
            },
            'not_ready' => fn () => $this->pair('una', 'udo')[1]->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x']),
            'already_sent' => function () {
                [$ann] = $this->pair('uma', 'uri');
                $this->offer($ann)->assertOk();

                return $this->offer($ann);
            },
            'no_session' => function () {
                $ann = $this->sender('zoe');
                $ann->send('share_created')->assertOk();

                return $ann->send('ping');
            },
        ], function (string $reason, TestResponse $response) {
            $this->assertSame([$reason, false], [$this->assertRefusalForm($response, 'state_conflict')['reason'], $response->json('error.retryable')]);
        });
    }

    public function test_every_delivery_control_has_its_documented_form(): void
    {
        $state = ['share_status', 'role', 'own_status', 'peer_present', 'approved_request_id', 'negotiation', 'setup_complete'];
        $positioned = ['state', 'resync', 'restart', 'peer_left', 'share_locked', 'trust_failed'];

        $this->probeEach(config('signaling.protocol.controls'), [
            'state' => function () use ($state) {
                $ann = $this->sender();
                $ann->send('share_created')->assertOk();
                $items = $ann->receive();
                $this->assertEqualsCanonicalizing([...$state, 'pending_request_ids', 'locked'], array_keys($items[0]['body']['state']));

                return $items;
            },
            'resync' => function () use ($state) {
                [, $bob] = $this->pair('una', 'udo');
                $items = $bob->receive('poll', ['Raven-Resync' => '1']);
                $this->assertEqualsCanonicalizing($state, array_keys($items[0]['body']['state']));

                return $items;
            },
            'restart' => function () {
                [$ann, $bob] = $this->pair('uma', 'uri');
                $this->offer($ann)->assertOk();
                $ann->receive('poll', ['Raven-Resync' => '1']);
                $items = $bob->receive();
                $this->assertSame(2, collect($items)->firstWhere('body.type', 'restart')['body']['negotiation']);

                return $items;
            },
            'peer_left' => function () {
                [$ann, $bob] = $this->pair('vic', 'val');
                $bob->leave()->assertOk();
                $items = $ann->receive();
                $this->assertSame(['left', 2, $bob->requestId], array_map(fn ($key) => $items[0]['body'][$key], ['reason', 'negotiation', 'request_id']));

                return $items;
            },
            'share_locked' => function () {
                $ann = $this->sender('wes');
                $this->open($ann);
                for ($failure = 0; $failure < 20; $failure++) {
                    $eve = $this->peer('eve', 'receiver');
                    $eve->address = '192.0.2.'.(20 + intdiv($failure, 4));
                    $this->assertRefused($eve->send('share_join', ['code' => 'WRONGCODE']), 'access_denied');
                }

                return $ann->receive();
            },
            'trust_failed' => function () {
                [$ann, $bob] = $this->pair('tob', 'tom');
                $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
                $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
                $ann->send('sas_confirm', ['negotiation' => 1, 'confirmed' => false])->assertOk();

                return $ann->receive();
            },
            'replaced' => function () {
                [, $bob] = $this->pair('xan', 'xia');
                $this->clock->after(1_000, fn () => $bob->connect('stream'));

                return $bob->receive('stream');
            },
            'session_ended' => function () {
                [$ann, $bob] = $this->pair('yan', 'yua');
                $ann->leave()->assertOk();
                $items = $bob->receive();
                $this->assertSame('sender_left', end($items)['body']['reason']);

                return $items;
            },
        ], function (string $control, array $items) use ($positioned) {
            $item = collect($items)->firstWhere('body.type', $control);
            $this->assertNotNull($item, $control);
            $this->assertSame(['position', 'previous_position', 'kind', 'body'], array_keys($item));
            $this->assertSame('control', $item['kind']);
            $this->assertSame(in_array($control, $positioned, true), $item['position'] !== null, "{$control}: position");
            $starts = in_array($control, ['state', 'resync'], true);
            $this->assertSame($starts || $item['position'] === null, $item['previous_position'] === null, "{$control}: previous position");
            if ($starts) {
                $this->assertSame($item['position'], $item['body']['position']);
            }
        });
    }

    public function test_every_message_type_is_answered_in_the_documented_form(): void
    {
        $ann = $this->sender();
        $results = [];
        $send = function (Peer $from, string $type, array $payload = [], array $headers = []) use (&$results) {
            $id = (string) Str::uuid();
            $answer = $from->send($type, $payload, $headers, ['msg_id' => $id])->assertOk();
            $this->assertSame(['accepted', 'msg_id', 'duplicate', 'result'], array_keys($answer->json()), $type);
            $this->assertSame([true, $id, false], [$answer->json('accepted'), $answer->json('msg_id'), $answer->json('duplicate')], $type);
            $results[$type] = array_keys($answer->json('result'));

            return $answer->json('result');
        };

        $code = $send($ann, 'share_created')['code'];
        $ann->receive();
        [$bob, $cat] = [$this->peer('bob', 'receiver'), $this->peer('cat', 'receiver')];
        $unwanted = $send($cat, 'share_join', ['code' => $code])['request_id'];
        $request = $send($bob, 'share_join', ['code' => $code])['request_id'];
        $asked = $ann->receive();
        $send($ann, 'share_rejected', ['request_id' => $unwanted]);
        $send($ann, 'share_approved', ['request_id' => $request]);
        $send($ann, 'sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $send($bob, 'sdp_answer', ['negotiation' => 1, 'sdp' => 'x']);
        $send($ann, 'ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 1]]]);
        $send($ann, 'sas_confirm', ['negotiation' => 1, 'confirmed' => true]);
        $send($bob, 'sas_confirm', ['negotiation' => 1, 'confirmed' => true]);
        $pong = $send($ann, 'ping')['pong'];
        $this->artisan('signal:test-transfer', ['share' => $this->share])->assertSuccessful();
        $send($bob, 'transfer_complete', [], ['Raven-Negotiation' => '1']);

        // The service creates the other two.
        $this->assertSame(['share_request', 'share_request'], Peer::types($asked));
        $this->assertSame('pong', $pong['type']);
        $this->assertEqualsCanonicalizing(array_keys(config('signaling.protocol.messages')), [...array_keys($results), 'share_request', 'pong']);
        $this->assertSame(['share_created' => ['code'], 'share_join' => ['request_id'], 'ping' => ['pong']], array_filter($results));
        foreach ([$asked[0]['body'], $pong] as $created) {
            $this->assertEqualsCanonicalizing(config('signaling.protocol.envelope_fields'), array_keys($created));
        }
    }

    public function test_a_poll_answer_has_its_documented_form(): void
    {
        [$ann, $bob] = $this->pair();
        $this->offer($ann)->assertOk();
        $answer = $bob->connect('poll')->assertOk()->json();
        $this->assertSame(['items', 'held', 'retry_after_ms', 'reason'], array_keys($answer));
        $this->assertSame([true, 0, null], [$answer['held'], $answer['retry_after_ms'], $answer['reason']]);
    }

    public function test_every_principal_field_is_required(): void
    {
        preg_match_all('/^\| ((?:`\w+`(?:, )?)+) \|/m', (string) file_get_contents(base_path('../specs/002-signaling-control-plane/contracts/principal.md')), $rows);
        preg_match_all('/`(\w+)`/', implode(' ', $rows[1]), $fields);
        $this->assertEqualsCanonicalizing(['issuer', 'subject', 'session_expiry', 'authenticated_at', 'share_id', 'role'], $fields[1]);

        [$ann] = $this->pair();
        foreach ($fields[1] as $field) {
            $token = $this->token('ann', 'sender', [$field => null]);
            $this->assertRefused($this->request('GET', '/signal/poll', $token, ['Raven-Share' => $ann->share]), 'unauthenticated');
        }
    }
}
