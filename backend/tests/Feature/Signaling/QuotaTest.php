<?php

namespace Tests\Feature\Signaling;

use App\Signaling\JoinCode;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\Peer;

class QuotaTest extends SignalingTestCase
{
    /** Waits long enough that messages sent while preparing no longer count. */
    private function freshPair(): array
    {
        [$ann, $bob] = $this->pair();
        $this->clock->advance(61_000);

        return [$ann, $bob];
    }

    private function assertNoWaitHelps(TestResponse $response, string $limit, array $fields = []): void
    {
        $this->assertRefused($response, 'limit_exceeded', ['limit' => $limit, 'retryable' => false] + $fields);
        $this->assertArrayNotHasKey('retry_after_ms', $response->json('error'));
        $response->assertHeaderMissing('Retry-After');
    }

    private function candidates(Peer $peer, int $count): TestResponse
    {
        return $peer->send('ice_candidate', ['negotiation' => 1, 'candidates' => array_fill(0, $count, ['c' => 1])]);
    }

    public function test_the_61st_message_within_any_minute_is_refused(): void
    {
        [$ann, $bob] = $this->freshPair();
        for ($index = 0; $index < 60; $index++) {
            $ann->send('ping')->assertOk();
            $this->clock->advance(500);
        }
        // The other person has their own allowance.
        $bob->send('ping')->assertOk();
        $before = $this->snapshot();
        $response = $this->assertRefused($ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x']), 'limit_exceeded', ['limit' => 'messages', 'retryable' => true, 'retry_after_ms' => 30_000]);
        $response->assertHeader('Retry-After', '30');
        $this->assertSame($before, $this->snapshot());

        // The minute rolls: one more is allowed for each that is a minute old.
        $this->clock->advance(29_999);
        $this->assertRefused($ann->send('ping'), 'limit_exceeded', ['retry_after_ms' => 1]);
        $this->clock->advance(1);
        $ann->send('ping')->assertOk();
        $this->assertRefused($ann->send('ping'), 'limit_exceeded', ['retry_after_ms' => 500]);
    }

    public function test_repeated_and_refused_messages_do_not_count(): void
    {
        [$ann] = $this->freshPair();
        $ping = $ann->envelope('ping');
        for ($index = 0; $index < 70; $index++) {
            $ann->sendRaw($ping)->assertOk();
            $this->assertRefused($ann->send('sdp_offer', ['negotiation' => 9, 'sdp' => 'x']), 'state_conflict');
        }
        for ($index = 1; $index < 60; $index++) {
            $ann->send('ping')->assertOk();
        }
        $this->assertRefused($ann->send('ping'), 'limit_exceeded');
        // A repeat still returns its saved result at the limit.
        $ann->sendRaw($ping)->assertOk()->assertJson(['duplicate' => true]);
    }

    public function test_reconnecting_or_changing_method_does_not_reset_the_message_limit(): void
    {
        [$ann] = $this->freshPair();
        for ($index = 0; $index < 60; $index++) {
            $ann->send('ping')->assertOk();
        }
        foreach (['poll', 'poll'] as $method) {
            $ann->connect($method)->assertOk();
            $this->assertRefused($ann->send('ping'), 'limit_exceeded', ['limit' => 'messages']);
        }
        $this->clock->after(1_000, fn () => $this->assertRefused($ann->send('ping'), 'limit_exceeded', ['limit' => 'messages']));
        $ann->receive('stream');
    }

    public function test_the_201st_candidate_is_refused_even_after_joining_again(): void
    {
        [$ann, $bob] = $this->pair();
        $code = $this->reopenedCode();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        for ($batch = 0; $batch < 9; $batch++) {
            $this->candidates($bob, 20)->assertOk();
        }
        $this->candidates($bob, 10)->assertOk();

        // A batch that does not fit is refused whole.
        $before = $this->snapshot();
        $this->assertNoWaitHelps($this->candidates($bob, 11), 'candidates', ['remaining' => 10]);
        $this->assertSame($before, $this->snapshot());
        $this->candidates($bob, 10)->assertOk();
        $this->assertNoWaitHelps($this->candidates($bob, 1), 'candidates', ['remaining' => 0]);

        // The rest of the exchange still works, and the other person has their own allowance.
        $bob->send('sdp_answer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $this->candidates($ann, 20)->assertOk();

        $bob->leave()->assertOk();
        $again = $this->join('bob', $code);
        $ann->send('share_approved', ['request_id' => $again->requestId])->assertOk();
        $attempt = DB::table('signal_shares')->value('negotiation');
        $ann->send('sdp_offer', ['negotiation' => $attempt, 'sdp' => 'x'])->assertOk();
        $this->assertNoWaitHelps($again->send('ice_candidate', ['negotiation' => $attempt, 'candidates' => [['c' => 1]]]), 'candidates', ['remaining' => 0]);
    }

    /** Sets a known code, because the first one was shown only when the share was created. */
    private function reopenedCode(): string
    {
        $hash = $this->app->make(JoinCode::class)->protect($this->share, 'KNOWN');
        DB::table('signal_shares')->where('id', $this->share)->update(['code_hash' => $hash]);

        return 'KNOWN';
    }

    /** One user with three sessions, in different roles. */
    private function threeSessions(): array
    {
        $shares = array_map(fn () => (string) Str::uuid(), range(1, 5));
        $this->open($this->sender('ann', $shares[0]));
        $this->open($this->sender('ann', $shares[1]));
        $this->join('ann', $this->open($this->sender('bob', $shares[2])), $shares[2]);

        return $shares;
    }

    public function test_the_fourth_session_is_refused_however_it_starts(): void
    {
        $shares = $this->threeSessions();
        $fourth = $this->sender('ann', $shares[3]);
        $fourth->send('share_created')->assertOk();
        $code = $this->open($this->sender('dan', $shares[4]));
        $before = $this->snapshot();

        $this->assertNoWaitHelps($fourth->connect('poll'), 'sessions');
        $this->assertNoWaitHelps($fourth->connect('stream'), 'sessions');
        $this->assertNoWaitHelps($this->peer('ann', 'receiver', $shares[4])->send('share_join', ['code' => $code]), 'sessions');
        $this->assertSame($before, $this->snapshot());

        // Reconnecting to an existing session needs no new place.
        $this->sender('ann', $shares[0])->connect('poll')->assertOk();
        // Another user is unaffected, and leaving frees a place.
        $this->sender('dan', $shares[4])->connect('poll')->assertOk();
        $this->sender('ann', $shares[1])->leave()->assertOk();
        $fourth->connect('poll')->assertOk();
    }

    public function test_vanished_sessions_on_other_shares_do_not_count(): void
    {
        $shares = $this->threeSessions();
        $fourth = $this->sender('ann', $shares[3]);
        $fourth->send('share_created')->assertOk();
        $this->clock->advance(119_000);
        $this->assertNoWaitHelps($fourth->connect('poll'), 'sessions');
        $this->clock->advance(1_001);
        $fourth->connect('poll')->assertOk();
        // The other rows are still active, because nothing has touched those shares.
        $this->assertSame(1, DB::table('signal_sessions as s')->join('signal_participants as p', 'p.id', '=', 's.participant_id')->where('p.share_id', $shares[0])->where('s.status', 'active')->count());
    }

    public function test_sessions_on_an_expired_share_do_not_count(): void
    {
        $shares = $this->threeSessions();
        DB::table('signal_shares')->where('id', $shares[0])->update(['expires_at' => '2026-12-31 00:00:00.000000']);
        $this->open($this->sender('ann', $shares[3]));
        $this->assertSame(4, DB::table('signal_sessions')->where('status', 'active')->where('principal_id', DB::table('signal_shares')->where('id', $shares[3])->value('owner_id'))->count());
    }
}
