<?php

namespace Tests\Feature\Signaling;

use App\Signaling\Clock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\FakeClock;
use Tests\Support\Peer;
use Tests\Support\TestPrincipals;
use Tests\TestCase;

abstract class SignalingTestCase extends TestCase
{
    use RefreshDatabase;

    protected FakeClock $clock;

    protected string $share;

    protected function setUp(): void
    {
        parent::setUp();
        $this->clock = new FakeClock;
        $this->app->instance(Clock::class, $this->clock);
        $this->share = (string) Str::uuid();
    }

    protected function token(string $subject, string $role, array $changes = []): string
    {
        $share = $changes['share_id'] ?? $this->share;

        return TestPrincipals::token(TestPrincipals::claims($subject, $share, $role, $this->nowMs(), $changes));
    }

    protected function peer(string $subject, string $role, ?string $share = null): Peer
    {
        return new Peer($subject, $role, $share ?? $this->share, function (Peer $peer, string $method, string $path, array $headers, string $body) {
            $token = $this->token($peer->subject, $peer->role, ['share_id' => $peer->share] + $peer->claims);

            return $this->request($method, $path, $token, $headers, $body, ['REMOTE_ADDR' => $peer->address]);
        });
    }

    protected function sender(string $subject = 'ann', ?string $share = null): Peer
    {
        return $this->peer($subject, 'sender', $share);
    }

    /** Creates the share, connects the sender and returns the join code. */
    protected function open(Peer $sender): string
    {
        $code = $sender->send('share_created')->assertOk()->json('result.code');
        $sender->receive();

        return $code;
    }

    protected function join(string $subject, string $code, ?string $share = null): Peer
    {
        $receiver = $this->peer($subject, 'receiver', $share);
        $receiver->requestId = $receiver->send('share_join', ['code' => $code])->assertOk()->json('result.request_id');

        return $receiver;
    }

    /** Returns a connected sender and an approved receiver who have both read everything so far. */
    protected function pair(string $sender = 'ann', string $receiver = 'bob', ?string $share = null): array
    {
        $ann = $this->sender($sender, $share);
        $bob = $this->join($receiver, $this->open($ann), $share);
        $ann->send('share_approved', ['request_id' => $bob->requestId])->assertOk();
        $ann->receive();
        $bob->receive();
        while ($bob->position < $this->lastPosition($bob)) {
            $bob->receive();
        }

        return [$ann, $bob];
    }

    protected function lastPosition(Peer $peer): int
    {
        return (int) DB::table('signal_sessions')
            ->join('signal_participants', 'signal_participants.id', '=', 'signal_sessions.participant_id')
            ->where('signal_participants.share_id', $peer->share)->where('role', $peer->role)
            ->where('signal_sessions.status', 'active')->max('last_position');
    }

    protected function nowMs(): int
    {
        return (int) $this->clock->now()->getTimestampMs();
    }

    /** Sends a request over a simulated encrypted connection. */
    protected function request(string $method, string $path, ?string $token, array $headers = [], string $body = '', array $server = []): TestResponse
    {
        if ($token !== null) {
            $headers['Authorization'] = $token;
        }
        foreach ($headers as $name => $value) {
            $server['HTTP_'.strtoupper(str_replace('-', '_', $name))] = $value;
        }

        return $this->call($method, 'https://localhost'.$path, [], [], [], $server + ['CONTENT_TYPE' => 'application/json'], $body);
    }

    /** Everything a refused message must leave alone. Contact is presence only, so it is left out. */
    protected function snapshot(): array
    {
        $rows = [];
        foreach (['signal_shares', 'signal_participants', 'signal_sessions', 'signal_messages', 'signal_message_ids'] as $table) {
            $rows[$table] = DB::table($table)->get()->map(fn (object $row) => array_diff_key((array) $row, ['last_contact_at' => true, 'present_until' => true]))->all();
        }

        return $rows;
    }

    protected function assertRefused(TestResponse $response, string $category, array $fields = []): TestResponse
    {
        $response->assertStatus(config("signaling.protocol.refusals.{$category}"));
        $error = $response->json('error');
        $this->assertSame($category, $error['category'] ?? null, $response->getContent());
        $this->assertIsBool($error['retryable'] ?? null);
        foreach ($fields as $name => $value) {
            $this->assertSame($value, $error[$name] ?? null, $name);
        }

        return $response;
    }
}
