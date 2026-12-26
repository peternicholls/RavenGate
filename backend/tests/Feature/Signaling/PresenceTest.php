<?php

namespace Tests\Feature\Signaling;

use App\Signaling\ProtectedHash;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\Peer;

class PresenceTest extends SignalingTestCase
{
    /** Two pending receivers, one of them approved. */
    private function group(): array
    {
        $ann = $this->sender();
        $code = $this->open($ann);
        $bob = $this->join('bob', $code);
        $ann->send('share_approved', ['request_id' => $bob->requestId])->assertOk();
        $cat = $this->join('cat', $code);
        foreach ([$ann, $bob, $cat] as $peer) {
            while ($peer->position === null || $peer->position < $this->positionOf($peer)) {
                $peer->receive();
            }
        }

        return [$ann, $bob, $cat, $code];
    }

    private function positionOf(Peer $peer): int
    {
        return (int) $this->sessionOf($peer)->last_position;
    }

    private function sessionOf(Peer $peer): object
    {
        return DB::table('signal_sessions as s')->join('signal_participants as p', 'p.id', '=', 's.participant_id')
            ->join('signal_principals as i', 'i.id', '=', 's.principal_id')
            ->where('p.share_id', $peer->share)
            ->where('i.identity_hash', $this->app->make(ProtectedHash::class)->identity('https://issuer.test', $peer->subject))
            ->orderByDesc('s.id')->select('s.*', 'p.request_status')->first();
    }

    /** Moves time on while the named people stay in contact. */
    private function pass(int $seconds, Peer ...$present): void
    {
        for ($left = $seconds; $left > 0; $left -= 30) {
            $this->clock->advance(min(30, $left) * 1000);
            foreach ($present as $peer) {
                $peer->send('ping');
            }
        }
    }

    public function test_returning_within_two_minutes_keeps_the_place(): void
    {
        [$ann, $bob] = $this->pair();
        $this->pass(120, $ann);

        $this->assertSame([], $bob->receive());
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->assertSame(['sdp_offer'], Peer::types($bob->receive()));
    }

    public function test_someone_away_for_longer_must_join_and_be_approved_again(): void
    {
        [$ann, $bob, , $code] = $this->group();
        $this->pass(121, $ann);

        $items = $bob->receive();
        $this->assertSame([['type' => 'session_ended', 'reason' => 'timed_out']], array_column($items, 'body'));
        $this->assertRefused($bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x']), 'access_denied');

        $bob->requestId = $bob->send('share_join', ['code' => $code])->assertOk()->json('result.request_id');
        $this->assertRefused($bob->send('sdp_answer', ['negotiation' => 2, 'sdp' => 'x']), 'access_denied');
        $ann->send('share_approved', ['request_id' => $bob->requestId])->assertOk();
        $ann->send('sdp_offer', ['negotiation' => 2, 'sdp' => 'x'])->assertOk();
    }

    public static function departures(): array
    {
        return ['leaving' => ['left'], 'timing out' => ['timed_out'], 'failed recovery' => ['failed']];
    }

    private function go(Peer $who, string $how, Peer ...$others): void
    {
        match ($how) {
            'left' => $who->leave()->assertOk(),
            'failed' => $who->leave(['Raven-Leave-Reason' => 'recovery_failed'])->assertOk(),
            'timed_out' => $this->pass(121, ...$others),
        };
    }

    #[DataProvider('departures')]
    public function test_the_approved_receiver_goes(string $how): void
    {
        [$ann, $bob, $cat] = $this->group();
        $this->go($bob, $how, $ann, $cat);

        $body = $ann->receive()[0]['body'];
        $this->assertEquals(['type' => 'peer_left', 'reason' => $how, 'request_id' => $bob->requestId, 'negotiation' => 2], $body);
        $this->assertSame([], $cat->receive());
        $ended = $bob->receive('stream');
        $this->assertSame([['type' => 'session_ended', 'reason' => $how]], array_column($ended, 'body'));
        $this->assertSame($how === 'timed_out' ? 'timed_out' : 'left', $this->sessionOf($bob)->request_status);

        $ann->send('share_approved', ['request_id' => $cat->requestId])->assertOk();
    }

    #[DataProvider('departures')]
    public function test_a_pending_receiver_goes(string $how): void
    {
        [$ann, $bob, $cat] = $this->group();
        $this->go($cat, $how, $ann, $bob);

        $body = $ann->receive()[0]['body'];
        $this->assertEquals(['type' => 'peer_left', 'reason' => $how, 'request_id' => $cat->requestId, 'negotiation' => 1], $body);
        $this->assertSame([], $bob->receive());
        $this->assertSame([['type' => 'session_ended', 'reason' => $how]], array_column($cat->receive(), 'body'));
    }

    #[DataProvider('departures')]
    public function test_the_sender_goes(string $how): void
    {
        [$ann, $bob, $cat] = $this->group();
        $this->go($ann, $how, $bob, $cat);

        $this->assertSame([['type' => 'session_ended', 'reason' => "sender_{$how}"]], array_column($bob->receive(), 'body'));
        $this->assertSame('sender_gone', $this->sessionOf($bob)->request_status);
        $this->assertEquals([['type' => 'peer_left', 'reason' => $how, 'negotiation' => 2]], array_column($cat->receive(), 'body'));
        $this->assertSame($how, $this->sessionOf($ann)->end_reason);

        // The pending request waited for the sender to return.
        $state = $ann->receive()[0]['body']['state'];
        $this->assertSame([$cat->requestId], $state['pending_request_ids']);
        $this->assertNull($state['approved_request_id']);
        $ann->send('share_approved', ['request_id' => $cat->requestId])->assertOk();
    }

    public function test_a_held_request_reports_the_end_and_closes(): void
    {
        foreach (['stream', 'poll'] as $method) {
            $this->share = (string) Str::uuid();
            [$ann, $bob] = $this->pair("ann-{$method}", "bob-{$method}");
            $started = $this->clock->now();
            $this->clock->after(2_000, fn () => $ann->leave()->assertOk());
            $this->assertSame([['type' => 'session_ended', 'reason' => 'sender_left']], array_column($bob->receive($method), 'body'));
            $this->assertLessThanOrEqual(2_500, $started->diffInMilliseconds($this->clock->now()));
        }
    }

    public function test_leaving_again_has_no_further_effect(): void
    {
        [$ann, $bob] = $this->pair();
        $bob->leave()->assertOk();
        $bob->leave()->assertOk();
        $this->assertSame(['peer_left'], Peer::types($ann->receive()));
        $this->assertSame('left', $this->sessionOf($bob)->end_reason);
        $this->assertRefused($bob->leave(['Raven-Leave-Reason' => 'other']), 'malformed');
    }

    public function test_a_refused_message_neither_cancels_a_timeout_nor_revives_a_session(): void
    {
        [$ann, $bob] = $this->pair();
        $this->clock->advance(121_000);

        $this->assertRefused($bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x']), 'access_denied');
        $this->assertSame('ended', $this->sessionOf($bob)->status);
        $this->assertSame('ended', $this->sessionOf($ann)->status);
        $this->assertRefused($bob->send('ping'), 'state_conflict', ['reason' => 'no_session']);
        $this->assertSame('ended', $this->sessionOf($bob)->status);
    }

    public function test_a_waiting_peer_notices_a_timeout_by_itself(): void
    {
        [$ann, $bob] = $this->pair();
        $this->clock->advance(100_000);
        $ann->send('ping')->assertOk();
        // Bob last made contact 100 seconds ago, so his place ends while Ann's stream is open.
        $this->assertSame(['peer_left'], Peer::types($ann->receive('stream')));
    }

    public function test_a_live_stream_keeps_its_own_place(): void
    {
        [$ann, $bob] = $this->pair();
        $this->clock->advance(110_000);
        $ann->send('ping')->assertOk();
        $bob->receive('stream');
        $contact = $this->sessionOf($bob)->last_contact_at;
        $this->assertLessThanOrEqual(10, abs($this->clock->now()->diffInSeconds($contact)));
        $this->assertSame('active', $this->sessionOf($bob)->status);
    }

    /** The contact table in data-model.md. */
    public function test_which_outcomes_count_as_contact(): void
    {
        [$ann, $bob] = $this->pair();
        $ping = $bob->envelope('ping');
        $bob->sendRaw($ping)->assertOk();
        $offer = $ann->envelope('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $answer = ['negotiation' => 1, 'sdp' => 'x'];

        $counts = [
            'accepted' => fn () => $bob->send('ping')->assertOk(),
            'repeated' => fn () => $bob->sendRaw($ping)->assertOk(),
            'state conflict' => fn () => $this->assertRefused($bob->send('sdp_answer', $answer), 'state_conflict'),
        ];
        $doesNotCount = [
            'insecure' => fn () => $this->assertRefused($this->call('GET', 'http://localhost/signal/poll'), 'insecure_transport'),
            'oversized' => fn () => $this->assertRefused($bob->sendRaw(str_repeat('x', 8193)), 'oversized'),
            'unauthenticated' => fn () => $this->assertRefused($this->request('POST', '/signal/messages', 'Bearer x', [], $offer), 'unauthenticated'),
            'malformed' => fn () => $this->assertRefused($bob->sendRaw('{'), 'malformed'),
            'position' => fn () => $this->assertRefused($bob->send('ping', [], ['Raven-Applied' => '9999']), 'malformed'),
            'version' => fn () => $this->assertRefused($bob->send('ping', [], [], ['version' => 2]), 'unsupported_version'),
            'role' => fn () => $this->assertRefused($bob->send('sdp_offer', $answer), 'access_denied'),
        ];

        foreach ([[true, $counts], [false, $doesNotCount]] as [$expected, $cases]) {
            foreach ($cases as $name => $request) {
                $this->clock->advance(1_000);
                $before = $this->sessionOf($bob)->last_contact_at;
                $request();
                $this->assertSame($expected, $this->sessionOf($bob)->last_contact_at !== $before, $name);
            }
        }
    }

    public function test_a_place_is_lost_if_every_request_is_malformed_or_denied(): void
    {
        [$ann, $bob, $cat] = $this->group();
        for ($seconds = 0; $seconds <= 125; $seconds += 5) {
            $this->clock->advance(5_000);
            $ann->send('ping');
            $bob->sendRaw('{')->assertStatus(400);
            // A pending receiver may not send connection messages, or join again with a wrong code.
            $seconds % 10 === 0
                ? $this->assertRefused($cat->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x']), 'access_denied')
                : $this->assertContains($cat->send('share_join', ['code' => 'WRONG'])->status(), [403, 429]);
        }
        $this->assertSame('timed_out', $this->sessionOf($bob)->end_reason);
        $this->assertSame('timed_out', $this->sessionOf($cat)->end_reason);
        $this->assertSame('active', $this->sessionOf($ann)->status);
    }

    public function test_capacity_refusals_keep_the_place(): void
    {
        [$ann, $bob] = $this->pair();
        config(['signaling.workers' => 3, 'signaling.reserved_workers' => 3]);
        for ($seconds = 0; $seconds < 300; $seconds += 15) {
            $this->clock->advance(15_000);
            $this->assertRefused($ann->connect('stream'), 'capacity', ['retryable' => true]);
            $this->assertSame('capacity', $bob->connect('poll')->assertOk()->json('reason'));
        }
        config(['signaling.workers' => 8, 'signaling.reserved_workers' => 2]);
        $this->assertSame([], $bob->receive());
        $this->assertSame(['active', 'approved'], [$this->sessionOf($bob)->status, $this->sessionOf($bob)->request_status]);
        $this->assertSame('active', $this->sessionOf($ann)->status);
    }

    #[DataProvider('expiring')]
    public function test_delivery_stops_when_the_principal_expires(string $method): void
    {
        [$ann, $bob] = $this->pair();
        $bob->claims = ['session_expiry' => $this->nowMs() + 3_000];
        $this->clock->after(4_000, fn () => $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'secret'])->assertOk());
        $started = $this->clock->now();
        $response = $bob->connect($method);
        if ($method === 'stream') {
            $this->assertSame([], Peer::events($response->streamedContent()));
        } else {
            $this->assertRefused($response, 'unauthenticated');
        }
        $this->assertLessThanOrEqual(3_250, $started->diffInMilliseconds($this->clock->now()));
        $this->assertRefused($bob->connect($method), 'unauthenticated');
        $this->assertSame(0, DB::table('signal_connections')->count());

        $this->clock->advance(1_000);
        $bob->claims = [];
        $this->assertSame(['sdp_offer'], Peer::types($bob->receive($method)));
    }

    public static function expiring(): array
    {
        return ['stream' => ['stream'], 'poll' => ['poll']];
    }

    public function test_an_expired_share_ends_every_session(): void
    {
        [$ann, $bob] = $this->pair();
        DB::table('signal_shares')->update(['expires_at' => $this->clock->now()->addSeconds(2)->format('Y-m-d H:i:s.u')]);
        $this->assertSame([['type' => 'session_ended', 'reason' => 'expired']], array_column($bob->receive('stream'), 'body'));

        foreach ([$ann->connect('poll'), $ann->send('ping'), $bob->connect('stream'), $bob->leave()] as $response) {
            $this->assertRefused($response, 'share_ended');
        }
        $this->assertRefused($this->peer('eve', 'receiver')->connect('poll'), 'access_denied');
    }

    public function test_an_ended_receiver_reads_an_unread_rejection_for_ten_minutes(): void
    {
        $ann = $this->sender();
        $bob = $this->join('bob', $this->open($ann));
        $ann->send('share_rejected', ['request_id' => $bob->requestId])->assertOk();
        $this->pass(590, $ann);
        $this->assertSame(['share_rejected', 'session_ended'], Peer::types($this->peer('bob', 'receiver')->receive()));
        $this->pass(20, $ann);
        $this->assertSame(['session_ended'], Peer::types($this->peer('bob', 'receiver')->receive()));
    }
}
