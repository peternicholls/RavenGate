<?php

namespace Tests\Feature\Signaling;

use App\Signaling\ConfigurationCheck;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\Peer;

/** Follows "Stepping back" in data-model.md. Every direct connection here is only a report. */
class SteppingBackTest extends SignalingTestCase
{
    private const MINUTE = 60_000;

    private function report(Peer $peer, string $state, int $attempt = 1, array $changes = []): TestResponse
    {
        $applied = $peer->position === null ? [] : ['Raven-Applied' => (string) $peer->position];

        return $peer->send('ping', [], ['Raven-Direct' => $state, 'Raven-Negotiation' => (string) $attempt] + $applied, $changes);
    }

    private function assertAnswer(TestResponse $response, bool $direct, bool $waiting, bool $replaced = false): void
    {
        $result = $response->assertOk()->json('result');
        $this->assertSame('pong', $result['pong']['type']);
        unset($result['pong']);
        $this->assertSame(['direct' => $direct, 'waiting' => $waiting, 'replaced' => $replaced, 'next_ping_ms' => 60_000], $result);
    }

    private function setUpAttempt(Peer $ann, Peer $bob, int $attempt = 1): void
    {
        $ann->send('sdp_offer', ['negotiation' => $attempt, 'sdp' => 'x'])->assertOk();
        $bob->send('sdp_answer', ['negotiation' => $attempt, 'sdp' => 'x'])->assertOk();
    }

    private function confirm(Peer $ann, Peer $bob, int $attempt = 1): void
    {
        foreach ([$ann, $bob] as $peer) {
            $peer->send('sas_confirm', ['negotiation' => $attempt, 'confirmed' => true])->assertOk();
        }
        $ann->receive();
        $bob->receive();
    }

    /** @return array{Peer, Peer} a pair who have confirmed the first attempt and read everything */
    private function confirmedPair(string $sender = 'ann', string $receiver = 'bob', ?string $share = null): array
    {
        [$ann, $bob] = $this->pair($sender, $receiver, $share);
        $this->setUpAttempt($ann, $bob);
        $this->confirm($ann, $bob);

        return [$ann, $bob];
    }

    private function steppedBackPair(string $sender = 'ann', string $receiver = 'bob', ?string $share = null): array
    {
        [$ann, $bob] = $this->confirmedPair($sender, $receiver, $share);
        $this->assertAnswer($this->report($ann, 'connected'), true, false);
        $this->assertAnswer($this->report($bob, 'connected'), true, false);

        return [$ann, $bob];
    }

    private function sessionOf(Peer $peer): object
    {
        return DB::table('signal_sessions as s')->join('signal_participants as p', 'p.id', '=', 's.participant_id')
            ->where('p.share_id', $peer->share)->where('p.role', $peer->role)->orderByDesc('s.id')->select('s.*')->first();
    }

    private function attempt(): int
    {
        return (int) DB::table('signal_shares')->where('id', $this->share)->value('negotiation');
    }

    private function eventCount(string $event): int
    {
        return DB::table('signal_events')->where('event', $event)->count();
    }

    public function test_a_confirmed_peer_may_step_back_alone(): void
    {
        [$ann, $bob] = $this->confirmedPair();
        $this->assertAnswer($this->report($ann, 'connected'), true, false);
        $this->assertSame([1, null], [$this->sessionOf($ann)->direct_negotiation, $this->sessionOf($bob)->direct_negotiation]);
        $this->assertSame(0, DB::table('signal_connections')->count());
        $this->assertSame(1, $this->attempt());
    }

    public function test_reports_that_come_too_early_change_nothing(): void
    {
        [$ann, $bob] = $this->pair();
        $refuse = function (Peer $peer, string $state, int $attempt) {
            $before = $this->snapshot();
            $this->assertRefused($this->report($peer, $state, $attempt), 'state_conflict', ['reason' => 'not_ready']);
            $this->assertEquals($before, $this->snapshot());
        };

        $refuse($bob, 'lost', 1);
        $this->setUpAttempt($ann, $bob);
        $refuse($ann, 'connected', 1);
        $ann->send('sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
        $refuse($ann, 'connected', 1);
        $refuse($ann, 'connected', 2);
        $refuse($ann, 'lost', 2);
        $this->assertSame(0, $this->eventCount('direct_connected') + $this->eventCount('direct_lost'));
    }

    public function test_only_approved_peers_may_report(): void
    {
        $ann = $this->sender();
        $code = $this->open($ann);
        $bob = $this->join('bob', $code);
        $this->assertRefused($this->report($bob, 'connected'), 'access_denied');
        $this->assertRefused($this->report($ann, 'connected'), 'state_conflict', ['reason' => 'not_ready']);
        $this->assertRefused($this->report($this->peer('eve', 'receiver'), 'connected'), 'access_denied');
    }

    public static function malformedReports(): array
    {
        return [
            'unknown state' => ['ping', ['Raven-Direct' => 'finished', 'Raven-Negotiation' => '1']],
            'empty state' => ['ping', ['Raven-Direct' => '', 'Raven-Negotiation' => '1']],
            'no attempt' => ['ping', ['Raven-Direct' => 'connected']],
            'invalid attempt' => ['ping', ['Raven-Direct' => 'connected', 'Raven-Negotiation' => '0']],
            'another message' => ['transfer_complete', ['Raven-Direct' => 'connected', 'Raven-Negotiation' => '1']],
            'a new share' => ['share_created', ['Raven-Direct' => 'connected', 'Raven-Negotiation' => '1']],
        ];
    }

    #[DataProvider('malformedReports')]
    public function test_malformed_reports_are_refused(string $type, array $headers): void
    {
        [$ann, $bob] = $this->confirmedPair();
        $before = $this->snapshot();
        $this->assertRefused(($type === 'transfer_complete' ? $bob : $ann)->send($type, [], $headers), 'malformed');
        $this->assertEquals($before, $this->snapshot());
    }

    public function test_a_plain_ping_is_unchanged(): void
    {
        [$ann] = $this->steppedBackPair();
        $this->assertSame(['pong'], array_keys($ann->send('ping')->assertOk()->json('result')));
    }

    public function test_a_check_in_tells_of_waiting_items_until_they_are_collected(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 1]]])->assertOk();

        $this->assertAnswer($this->report($bob, 'connected'), true, true);
        $this->assertSame(['ice_candidate'], Peer::types($bob->receive()));
        $this->assertAnswer($this->report($bob, 'connected'), true, false);
        $this->assertSame(1, $this->attempt());
    }

    public function test_waiting_items_that_expire_do_not_restart_setup(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $ann->send('ice_candidate', ['negotiation' => 1, 'candidates' => [['c' => 1]]])->assertOk();
        for ($minute = 0; $minute < 11; $minute++) {
            $this->clock->advance(self::MINUTE);
            $this->report($ann, 'connected')->assertOk();
            $this->report($bob, 'connected')->assertOk();
        }
        $this->assertSame(['resync'], Peer::types($bob->receive()));
        $this->assertSame(1, $this->attempt());
        $this->assertAnswer($this->report($bob, 'connected'), true, false);
    }

    public function test_a_lost_connection_starts_one_new_attempt_and_keeps_the_approval(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $this->clock->advance(self::MINUTE);

        $this->assertAnswer($this->report($bob, 'lost'), false, true);
        // The other peer reports the same loss a moment later.
        $this->assertAnswer($this->report($ann, 'lost'), false, true);
        $this->assertSame(2, $this->attempt());
        $this->assertSame([1, 2], [$this->eventCount('direct_lost'), $this->eventCount('direct_connected')]);
        $this->assertNull($this->sessionOf($ann)->direct_negotiation);

        foreach ([$ann, $bob] as $peer) {
            $this->assertSame([['type' => 'restart', 'negotiation' => 2]], array_column($peer->receive(), 'body'));
            $this->assertRefused($this->report($peer, 'connected', 2), 'state_conflict', ['reason' => 'not_ready']);
        }
        $this->setUpAttempt($ann, $bob, 2);
        $this->confirm($ann, $bob, 2);
        $this->assertAnswer($this->report($ann, 'connected', 2), true, false);
    }

    public function test_a_check_in_for_an_earlier_attempt_asks_the_client_to_return(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $this->report($bob, 'lost')->assertOk();
        $this->assertAnswer($this->report($ann, 'connected'), false, true);
        $this->assertSame(2, $this->attempt());
    }

    public function test_a_repeated_lost_report_gives_the_same_answer(): void
    {
        [, $bob] = $this->steppedBackPair();
        $id = ['msg_id' => (string) Str::uuid()];
        $first = $this->report($bob, 'lost', 1, $id)->assertOk();
        $second = $this->report($bob, 'lost', 1, $id)->assertOk();
        $this->assertTrue($second->json('duplicate'));
        $this->assertEquals($first->json('result'), $second->json('result'));
        $this->assertSame(2, $this->attempt());
    }

    public function test_an_attempt_that_never_connected_can_be_reported_as_lost(): void
    {
        [$ann, $bob] = $this->pair();
        $this->setUpAttempt($ann, $bob);
        $this->assertAnswer($this->report($ann, 'lost'), false, true);
        $this->assertSame(2, $this->attempt());
    }

    public function test_nothing_restarts_after_completion(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $this->artisan('signal:test-transfer', ['share' => $this->share])->assertSuccessful();
        $bob->send('transfer_complete', [], ['Raven-Negotiation' => '1'])->assertOk();

        $this->assertRefused($this->report($ann, 'lost'), 'share_ended');
        $this->assertSame(1, $this->attempt());
        $this->assertContains('transfer_complete', Peer::types($ann->receive()));
        $this->assertSame([0, 1], [$this->eventCount('direct_lost'), $this->eventCount('transfer_completed')]);
    }

    public function test_a_report_opens_no_transfer_gate(): void
    {
        [, $bob] = $this->steppedBackPair();
        $this->assertRefused($bob->send('transfer_complete', [], ['Raven-Negotiation' => '1']), 'state_conflict', ['reason' => 'not_ready']);
    }

    public function test_the_place_is_kept_for_ten_minutes_after_the_last_check_in(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $this->clock->advance(9 * self::MINUTE);
        $this->report($ann, 'connected')->assertOk();
        $this->clock->advance(self::MINUTE);
        $this->assertAnswer($this->report($bob, 'connected'), true, false);

        $this->clock->advance(9 * self::MINUTE);
        $this->assertAnswer($this->report($ann, 'connected'), true, false);
        $this->clock->advance(self::MINUTE + 1);
        // Bob has gone. Ann learns of it at the next check-in.
        $this->assertAnswer($this->report($ann, 'connected'), false, true);
        $left = $ann->receive()[0]['body'];
        $this->assertSame(['peer_left', 'timed_out', 2], [$left['type'], $left['reason'], $left['negotiation']]);
        $this->assertSame([['type' => 'session_ended', 'reason' => 'timed_out']], array_column($bob->receive(), 'body'));
        $this->assertRefused($this->report($bob, 'connected'), 'access_denied');
    }

    public function test_an_ended_session_is_not_revived_by_a_check_in(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $this->clock->advance(10 * self::MINUTE + 1);
        $this->assertRefused($this->report($ann, 'connected'), 'state_conflict', ['reason' => 'no_session']);
        $this->assertRefused($this->report($bob, 'connected'), 'access_denied');
    }

    public function test_ordinary_contact_does_not_shorten_the_direct_period(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $ann->send('ping')->assertOk();
        // This poll waits for eight seconds.
        $this->assertSame([], $ann->receive());
        $this->clock->advance(10 * self::MINUTE - config('signaling.protocol.times.poll_wait_ms'));
        $this->assertAnswer($this->report($ann, 'connected'), true, false);
    }

    public function test_a_quiet_peer_has_two_minutes_from_the_start_of_a_new_attempt(): void
    {
        foreach ([2 * self::MINUTE => 'active', 2 * self::MINUTE + 1 => 'ended'] as $away => $status) {
            $this->share = (string) Str::uuid();
            [$ann, $bob] = $this->steppedBackPair("ann{$away}", "bob{$away}");
            $this->clock->advance(9 * self::MINUTE);
            // Ann reloads her page, so she has no position.
            $ann->position = null;
            $ann->receive();
            $this->assertSame(2, $this->attempt());
            $this->assertSame('active', $this->sessionOf($bob)->status);

            $this->clock->advance($away - self::MINUTE);
            $ann->send('ping')->assertOk();
            $this->clock->advance(self::MINUTE);
            $ann->send('ping')->assertOk();
            $this->assertSame($status, $this->sessionOf($bob)->status);
        }
    }

    public function test_the_other_browser_of_the_same_user_is_not_pushed_out(): void
    {
        [$ann, $bob] = $this->steppedBackPair();
        $other = $this->peer('bob', 'receiver');
        $answer = null;
        $this->clock->after(1_000, function () use ($bob, &$answer) {
            $answer = $this->report($bob, 'connected');
        });
        $other->receive('stream');
        $this->assertAnswer($answer, false, true, true);
        $this->assertSame(2, $this->attempt());
    }

    public function test_people_who_have_stepped_back_count_towards_the_session_limit(): void
    {
        foreach (range(1, 3) as $number) {
            $this->steppedBackPair('ann', "bob{$number}", (string) Str::uuid());
        }
        $this->clock->advance(9 * self::MINUTE);
        $fourth = $this->sender('ann', (string) Str::uuid());
        $fourth->send('share_created')->assertOk();
        $this->assertRefused($fourth->connect('poll'), 'limit_exceeded', ['limit' => 'sessions']);
        $this->clock->advance(self::MINUTE + 1);
        $fourth->connect('poll')->assertOk();
    }

    public function test_the_service_does_not_start_with_periods_in_the_wrong_order(): void
    {
        foreach (['direct_ping_ms' => 120_000, 'direct_period_ms' => 120_000] as $name => $value) {
            config(["signaling.protocol.times.{$name}" => $value]);
            $this->assertStringContainsString('check-in interval', implode(' ', $this->app->make(ConfigurationCheck::class)->problems()));
            config(["signaling.protocol.times.{$name}" => $name === 'direct_ping_ms' ? 60_000 : 600_000]);
        }
        $this->assertSame([], $this->app->make(ConfigurationCheck::class)->problems());
    }

    public function test_reports_count_towards_the_message_limit(): void
    {
        [$ann] = $this->steppedBackPair();
        $this->clock->advance(self::MINUTE);
        for ($sent = 0; $sent < 60; $sent++) {
            $this->report($ann, 'connected')->assertOk();
        }
        $this->assertRefused($this->report($ann, 'connected'), 'limit_exceeded', ['limit' => 'messages']);
        $this->assertSame(2, $this->eventCount('direct_connected'));
    }
}
