<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

class JoinThrottleTest extends SignalingTestCase
{
    private function try(string $code, string $address = '192.0.2.10', ?string $share = null, string $subject = 'bob'): TestResponse
    {
        $peer = $this->peer($subject, 'receiver', $share);
        $peer->address = $address;

        return $peer->send('share_join', ['code' => $code]);
    }

    private function assertBlocked(TestResponse $response, int $retryAfterMs): void
    {
        $this->assertRefused($response, 'limit_exceeded', ['limit' => 'join_attempts', 'retryable' => true, 'retry_after_ms' => $retryAfterMs]);
        $response->assertHeader('Retry-After', (string) (int) ceil($retryAfterMs / 1000));
    }

    /** Leaves only the delay in force, so that it can be tested apart from the hourly limit. */
    private function forgetHourlyAttempts(): void
    {
        DB::table('signal_join_attempts')->delete();
    }

    private function throttle(): object
    {
        return DB::table('signal_join_throttles')->first();
    }

    public function test_the_sixth_attempt_within_an_hour_is_refused_whatever_code_was_typed(): void
    {
        $ann = $this->sender();
        $replaced = $ann->send('share_created')->json('result.code');
        $current = $ann->send('share_created')->json('result.code');
        $this->assertNotSame($replaced, $current);

        foreach ([$replaced, 'WRONG', strtolower($replaced), ' ', $replaced] as $code) {
            $this->assertRefused($this->try($code), 'access_denied');
            $this->clock->advance(60_000);
        }
        // The delay has passed, so only the hourly limit remains: an hour after the first attempt.
        $this->assertBlocked($this->try($current), 55 * 60_000);
        $this->assertBlocked($this->try('WRONG', subject: 'cat'), 55 * 60_000);
        $this->clock->advance(55 * 60_000 - 1);
        $this->assertBlocked($this->try($current), 1);
        $this->clock->advance(1);
        $this->try($current)->assertOk();
    }

    public function test_successful_attempts_also_count_towards_the_hourly_limit(): void
    {
        $code = $this->open($this->sender());
        for ($index = 0; $index < 5; $index++) {
            $this->try($code, subject: "bob{$index}")->assertOk();
        }
        $this->assertBlocked($this->try($code, subject: 'bob5'), 3_600_000);
    }

    public function test_a_repeated_join_message_is_not_another_attempt(): void
    {
        $code = $this->open($this->sender());
        $bob = $this->peer('bob', 'receiver');
        $join = $bob->envelope('share_join', ['code' => $code]);
        for ($index = 0; $index < 8; $index++) {
            $bob->sendRaw($join)->assertOk()->assertJson(['duplicate' => $index > 0]);
        }
        $this->assertSame(1, DB::table('signal_join_attempts')->count());
    }

    public function test_the_delay_doubles_from_the_fifth_failure_and_stops_at_an_hour(): void
    {
        $this->open($this->sender());
        for ($failure = 1; $failure <= 14; $failure++) {
            $this->assertRefused($this->try('WRONG'), 'access_denied');
            $this->forgetHourlyAttempts();
            if ($failure < 5) {
                continue;
            }
            $delay = [5 => 30, 60, 120, 240, 480, 960, 1920, 3600, 3600, 3600][$failure] * 1000;
            $this->assertBlocked($this->try('WRONG'), $delay);
            $this->clock->advance($delay);
        }
    }

    public function test_a_blocked_attempt_changes_nothing(): void
    {
        $code = $this->open($this->sender());
        for ($failure = 0; $failure < 5; $failure++) {
            $this->try('WRONG');
        }
        $before = [$this->snapshot(), $this->throttle(), DB::table('signal_join_attempts')->count()];
        for ($index = 0; $index < 10; $index++) {
            $this->assertRefused($this->try($index % 2 ? $code : 'WRONG'), 'limit_exceeded');
            $this->clock->advance(1_000);
        }
        $this->assertEquals($before, [$this->snapshot(), $this->throttle(), DB::table('signal_join_attempts')->count()]);
    }

    public function test_the_end_of_a_delay_does_not_override_the_hourly_limit(): void
    {
        $this->open($this->sender());
        for ($failure = 0; $failure < 5; $failure++) {
            $this->try('WRONG');
        }
        // The later of the two is stated.
        $this->assertBlocked($this->try('WRONG'), 3_600_000);
        $this->clock->advance(30_000);
        $this->assertBlocked($this->try('WRONG'), 3_570_000);
    }

    public function test_only_a_success_or_a_day_without_attempts_resets_the_delay(): void
    {
        $code = $this->open($this->sender());
        $fail = function () {
            $this->assertRefused($this->try('WRONG'), 'access_denied');
            $this->forgetHourlyAttempts();
        };
        array_map($fail, range(1, 4));
        $this->try($code)->assertOk();
        $this->forgetHourlyAttempts();
        array_map($fail, range(1, 5));
        $this->assertBlocked($this->try('WRONG'), 30_000);

        // Two hours clear the hourly count but not the failures in a row.
        $this->clock->advance(2 * 3_600_000);
        $fail();
        $this->assertBlocked($this->try('WRONG'), 60_000);

        // The share has expired by then, so use someone who was never a member of it.
        $this->clock->advance(86_400_000);
        $this->assertRefused($this->try('WRONG', subject: 'eve'), 'access_denied');
        $this->assertSame(1, (int) $this->throttle()->consecutive_failures);
    }

    public function test_other_addresses_and_shares_are_not_affected(): void
    {
        $code = $this->open($this->sender());
        $other = (string) Str::uuid();
        $otherCode = $this->open($this->sender('dan', $other));
        for ($failure = 0; $failure < 5; $failure++) {
            $this->try('WRONG');
        }
        $this->assertRefused($this->try($code), 'limit_exceeded');
        $this->try($code, '192.0.2.11', subject: 'cat')->assertOk();
        $this->try($otherCode, share: $other)->assertOk();
    }

    public function test_the_case_of_the_share_identifier_does_not_matter(): void
    {
        $this->open($this->sender());
        for ($failure = 0; $failure < 5; $failure++) {
            $share = $failure % 2 ? strtoupper($this->share) : $this->share;
            $this->assertRefused($this->try('WRONG', share: $share), 'access_denied');
        }
        $this->assertRefused($this->try('WRONG'), 'limit_exceeded');
    }

    public function test_an_unknown_share_is_limited_in_the_same_way(): void
    {
        $this->open($this->sender());
        $describe = function (?string $share) {
            $answers = [];
            foreach ([0, 0, 0, 0, 0, 0, 30_000, 3_570_000] as $wait) {
                $this->clock->advance($wait);
                $response = $this->try('WRONG', share: $share);
                $answers[] = [$response->status(), $response->json()];
            }

            return $answers;
        };
        $this->assertSame($describe(null), $describe((string) Str::uuid()));
    }

    public function test_only_protected_values_are_stored(): void
    {
        $this->open($this->sender());
        $this->try('SECRETCODE');
        $rows = json_encode([DB::table('signal_join_attempts')->get(), DB::table('signal_join_throttles')->get()]);
        foreach (['SECRETCODE', '192.0.2.10', $this->share] as $value) {
            $this->assertStringNotContainsString($value, $rows);
        }
    }
}
