<?php

namespace Tests\Feature\Signaling;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\Peer;

class EnvelopeRefusalTest extends SignalingTestCase
{
    /** A valid message of every type that a client may send, with its sender's role. */
    private const VALID = [
        'share_created' => ['sender', []],
        'share_join' => ['receiver', ['code' => 'ABC']],
        'share_approved' => ['sender', ['request_id' => '0b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002']],
        'share_rejected' => ['sender', ['request_id' => '0b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002']],
        'sdp_offer' => ['sender', ['negotiation' => 1, 'sdp' => 'x']],
        'sdp_answer' => ['receiver', ['negotiation' => 1, 'sdp' => 'x']],
        'ice_candidate' => ['sender', ['negotiation' => 1, 'candidates' => [['candidate' => 'x']]]],
        'sas_confirm' => ['receiver', ['negotiation' => 1, 'confirmed' => true]],
        'transfer_complete' => ['receiver', []],
        'ping' => ['sender', []],
    ];

    /** Sends each body and checks that it is refused, stored nowhere and never delivered. */
    private function assertAllRefused(iterable $bodies, string $category = 'malformed'): void
    {
        [$ann, $bob] = $this->pair();
        $people = ['sender' => $ann, 'receiver' => $bob];
        $before = $this->snapshot();

        foreach ($bodies as $name => [$role, $body]) {
            $peer = $people[$role];
            $response = $peer->sendRaw($body($peer), ['Raven-Negotiation' => '1']);
            $this->assertSame($category, $response->json('error.category'), "{$name}: {$response->getContent()}");
            $this->assertFalse($response->json('error.retryable'), $name);
            $this->assertSame($before, $this->snapshot(), $name);
        }

        foreach (['poll', 'stream'] as $method) {
            $this->assertSame([], $ann->receive($method));
            $this->assertSame([], $bob->receive($method));
        }
        // The peers can still use the share afterwards.
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->assertSame(['sdp_offer'], Peer::types($bob->receive()));
    }

    /** Changes the decoded message, so that the test can also build things PHP arrays cannot express. */
    private static function changed(string $type, callable $change): array
    {
        [$role, $payload] = self::VALID[$type];

        return [$role, function (Peer $peer) use ($type, $payload, $change) {
            $message = json_decode($peer->envelope($type, $payload));
            $change($message);

            return (string) json_encode($message);
        }];
    }

    public function test_each_envelope_field_is_required_and_no_others_are_allowed(): void
    {
        $cases = [];
        foreach (array_keys(self::VALID) as $type) {
            foreach (['type', 'version', 'msg_id', 'timestamp', 'share_id', 'payload'] as $field) {
                $cases["{$type} without {$field}"] = self::changed($type, function ($message) use ($field) {
                    unset($message->{$field});
                });
            }
            $cases["{$type} with an extra field"] = self::changed($type, fn ($message) => $message->extra = 1);
        }
        $this->assertAllRefused($cases);
    }

    public function test_each_payload_field_is_required_and_no_others_are_allowed(): void
    {
        $cases = [];
        foreach (self::VALID as $type => [, $payload]) {
            foreach (array_keys($payload) as $field) {
                $cases["{$type} without {$field}"] = self::changed($type, function ($message) use ($field) {
                    unset($message->payload->{$field});
                });
            }
            $cases["{$type} with an extra payload field"] = self::changed($type, fn ($message) => $message->payload->extra = 1);
        }
        $this->assertAllRefused($cases);
    }

    #[DataProvider('badValues')]
    public function test_a_field_with_a_bad_value_is_refused(string $type, string $path, array $values): void
    {
        $cases = [];
        foreach ($values as $value) {
            $cases["{$path} = ".json_encode($value)] = self::changed($type, function ($message) use ($path, $value) {
                str_starts_with($path, 'payload.') ? $message->payload->{substr($path, 8)} = $value : $message->{$path} = $value;
            });
        }
        $this->assertAllRefused($cases);
    }

    public static function badValues(): array
    {
        $uuids = [null, 1, '', 'x', [], '0b0c1c2e-5a64-1d43-8a4e-0f6d8ff1a002', "0b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002\n", '{0b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002}'];
        $attempts = [null, 0, -1, 1.5, '1', true, [], 1e30];

        return [
            ['ping', 'type', [null, 1, '', 'PING', 'unknown', ['ping']]],
            ['ping', 'version', [null, '1', 1.5, true, []]],
            ['ping', 'msg_id', $uuids],
            ['ping', 'share_id', $uuids],
            ['ping', 'timestamp', [null, -1, 1.5, '1', true, 1e30]],
            ['ping', 'payload', [null, 1, '', [], [1]]],
            ['share_approved', 'payload.request_id', $uuids],
            ['share_join', 'payload.code', [null, 1, '', [], str_repeat('A', 65)]],
            ['sdp_offer', 'payload.negotiation', $attempts],
            ['ice_candidate', 'payload.negotiation', $attempts],
            ['sdp_offer', 'payload.sdp', [null, 1, '', []]],
            ['sas_confirm', 'payload.confirmed', [null, 1, 'true', []]],
            ['ice_candidate', 'payload.candidates', [null, [], 'x', (object) [], (object) ['0' => (object) []], ['x'], [[]], [null], [(object) [], 1]]],
        ];
    }

    public function test_text_that_is_not_valid_json_is_refused(): void
    {
        $raw = fn (string $body) => ['sender', fn () => $body];
        $replace = fn (string $from, string $to) => ['sender', fn (Peer $peer) => str_replace($from, $to, $peer->envelope('sdp_offer', ['negotiation' => 1, 'sdp' => 'MARK']))];

        $this->assertAllRefused([
            'empty' => $raw(''),
            'cut off' => $raw('{"type":'),
            'null' => $raw('null'),
            'a number' => $raw('1'),
            'a list' => $raw('[]'),
            'an empty object' => $raw('{}'),
            'invalid UTF-8' => $replace('MARK', "\xC3\x28"),
            'half a character' => $replace('MARK', "\xE2\x82"),
            'an unpaired surrogate' => $replace('MARK', '\ud800'),
            'a byte order mark' => ['sender', fn (Peer $peer) => "\xEF\xBB\xBF".$peer->envelope('ping')],
            'text after the message' => ['sender', fn (Peer $peer) => $peer->envelope('ping').'x'],
            'nested too deeply' => ['sender', fn (Peer $peer) => str_replace('"MARK"', str_repeat('[', 40).str_repeat(']', 40), $peer->envelope('ice_candidate', ['negotiation' => 1, 'candidates' => [['x' => 'MARK']]]))],
        ]);
    }

    public function test_an_unknown_version_is_refused_as_such(): void
    {
        $this->assertAllRefused([
            'later' => self::changed('ping', fn ($message) => $message->version = 2),
            'earlier' => self::changed('ping', fn ($message) => $message->version = 0),
            // A later version may use other fields, so the version is checked before them.
            'with other fields' => self::changed('ping', function ($message) {
                $message->version = 2;
                $message->extra = 1;
                unset($message->payload);
            }),
        ], 'unsupported_version');
    }

    public function test_messages_that_only_the_service_creates_are_refused(): void
    {
        [$ann, $bob] = $this->pair();
        $before = $this->snapshot();
        foreach ([[$ann, 'share_request', ['request_id' => $bob->requestId]], [$ann, 'pong', []], [$bob, 'share_rejected', ['request_id' => $bob->requestId]]] as [$peer, $type, $payload]) {
            $this->assertRefused($peer->send($type, $payload), 'access_denied');
        }
        $this->assertSame($before, $this->snapshot());
    }

    #[DataProvider('badHeaders')]
    public function test_a_bad_header_is_refused(string $method, string $header, array $values): void
    {
        [, $bob] = $this->pair();
        $before = $this->snapshot();
        foreach ($values as $value) {
            $response = match ($method) {
                'messages' => $bob->send('transfer_complete', [], [$header => $value] + ['Raven-Negotiation' => '1']),
                'leave' => $bob->leave([$header => $value]),
                default => $bob->connect($method, [$header => $value]),
            };
            $this->assertRefused($response, 'malformed');
        }
        $this->assertSame($before, $this->snapshot());
    }

    public static function badHeaders(): array
    {
        $positions = ['', '-1', '1.5', 'x', ' 1', '99999999999999999999', '999999'];

        return [
            ['messages', 'Raven-Applied', $positions],
            ['leave', 'Raven-Applied', $positions],
            ['stream', 'Last-Event-ID', $positions],
            ['poll', 'Last-Event-ID', $positions],
            ['stream', 'Raven-Resync', ['', '0', 'yes']],
            ['poll', 'Raven-Resync', ['', '0', 'yes']],
            ['stream', 'Raven-Claim', ['', 'x', str_repeat('g', 32)]],
            ['messages', 'Raven-Negotiation', ['', '0', '-1', 'x', '1.0']],
            ['leave', 'Raven-Leave-Reason', ['', 'other']],
            ['poll', 'Raven-Share', ['', 'x']],
        ];
    }

    /** Each request fails a check and every later one, so the answer shows which ran first. */
    public function test_checks_run_in_the_documented_order(): void
    {
        [$ann, $bob] = $this->pair();
        $other = ['share_id' => '0b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002'];
        $large = str_repeat('x', 8193);
        $send = fn (string $body) => $ann->sendRaw($body);

        $this->assertRefused($this->call('POST', 'http://localhost/signal/messages', content: $large), 'insecure_transport');
        $this->assertRefused($this->request('POST', '/signal/messages', 'Bearer x', [], $large), 'oversized');
        $this->assertRefused($this->request('POST', '/signal/messages', 'Bearer x', [], '{'), 'unauthenticated');
        $this->assertRefused($send('{"version":2'), 'malformed');
        $this->assertRefused($send($ann->envelope('unknown', [], $other + ['version' => 2])), 'unsupported_version');
        $this->assertRefused($send($ann->envelope('unknown', [], $other)), 'malformed');
        $this->assertRefused($send($ann->envelope('sdp_answer', ['negotiation' => 9, 'sdp' => 'x'], $other)), 'access_denied');

        // A repeated message returns its saved result even if the state has since changed.
        $offer = $ann->envelope('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $ann->sendRaw($offer)->assertOk();
        $bob->leave()->assertOk();
        $ann->sendRaw($offer)->assertOk()->assertJson(['duplicate' => true]);
        $this->assertRefused($ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']), 'state_conflict', ['reason' => 'old_negotiation']);
    }

    public function test_a_refusal_never_repeats_what_was_sent(): void
    {
        [$ann] = $this->pair();
        foreach ([
            $ann->envelope('sdp_offer', ['negotiation' => 9, 'sdp' => 'MARKER']),
            $ann->envelope('sdp_offer', ['negotiation' => 'MARKER', 'sdp' => 'MARKER']),
            $ann->envelope('MARKER', ['MARKER' => 'MARKER']),
            'MARKER',
        ] as $body) {
            $response = $ann->sendRaw($body);
            $this->assertGreaterThanOrEqual(400, $response->status());
            $this->assertStringNotContainsString('MARKER', $response->baseResponse->headers.$response->getContent());
        }
    }
}
