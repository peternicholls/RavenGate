<?php

namespace Tests\Feature\Beta;

use App\Signaling\Clock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\FakeClock;
use Tests\TestCase;

class ShareAccessTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'signaling.test_principals.enabled' => false,
            'identity.issuer' => 'https://issuer.example/',
            'identity.allowed_emails' => ['sender@example.test', 'receiver@example.test', 'other@example.test'],
        ]);
        $this->app->instance(Clock::class, new FakeClock(now('UTC')->format('Y-m-d H:i:s.u')));
        $this->withCredentials();
    }

    /** Creates a separate browser login, including a distinct session cookie. */
    private function login(string $name): void
    {
        $store = $this->app['session.store'];
        $store->invalidate();
        $store->regenerateToken();
        $now = time();
        $this->withSession(['raven.identity' => [
            'issuer' => 'https://issuer.example/', 'subject' => $name,
            'email' => $name.'@example.test', 'authenticated_at' => $now - 1, 'expires_at' => $now + 3600,
        ]]);
        $this->withCookie(config('session.cookie'), $store->getId());
        $this->getJson('https://localhost/api/session')->assertJsonPath('user.email', $name.'@example.test');
    }

    private function signal(array $grant, string $type, array $payload = [], array $headers = [])
    {
        return $this->postJson('https://localhost/signal/messages', [
            'type' => $type, 'version' => 1, 'msg_id' => (string) Str::uuid(),
            'timestamp' => (int) floor(microtime(true) * 1000), 'share_id' => $grant['shareId'],
            'payload' => (object) $payload,
        ], ['Authorization' => $grant['authorization']] + $headers);
    }

    private function connect(array $grant): void
    {
        $this->getJson('https://localhost/signal/poll', [
            'Authorization' => $grant['authorization'], 'Raven-Share' => $grant['shareId'],
        ])->assertOk();
    }

    public function test_grants_are_bound_to_login_identity_and_share(): void
    {
        $this->login('sender');
        $grant = $this->postJson('https://localhost/api/shares', ['tailnet' => true])->assertOk()->json();
        $code = $this->signal($grant, 'share_created')->assertOk()->json('result.code');
        $this->connect($grant);
        $this->assertNotEmpty($code);
        $this->connect($grant);
        $this->assertTrue((bool) DB::table('signal_shares')->where('id', $grant['shareId'])->value('tailnet'));

        $this->login('receiver');
        $this->signal($grant, 'ping')->assertUnauthorized();
        $join = $this->postJson('https://localhost/api/shares/join', [
            'shareId' => $grant['shareId'], 'code' => $code,
        ])->assertOk()->assertJson(['tailnet' => true, 'senderEmail' => 'sender@example.test'])->json();
        $this->signal($join, 'share_join', ['code' => $code])->assertOk();
        $this->getJson('https://localhost/api/shares/'.$grant['shareId'])->assertOk()
            ->assertJsonPath('senderEmail', 'sender@example.test')->assertJsonPath('pending', []);

        $this->login('other');
        $this->getJson('https://localhost/api/shares/'.$grant['shareId'])->assertForbidden();
        $this->postJson('https://localhost/api/shares/'.$grant['shareId'].'/grant', ['role' => 'sender'])->assertForbidden();
        $this->signal($join, 'ping')->assertUnauthorized();

        $this->login('sender');
        // Even the same identity in a new login cannot reuse a previous session's grant.
        $this->signal($grant, 'ping')->assertUnauthorized();
        $renewed = $this->postJson('https://localhost/api/shares/'.$grant['shareId'].'/grant', ['role' => 'sender'])->assertOk()->json();
        $this->signal($renewed, 'ping')->assertOk();
        $status = $this->getJson('https://localhost/api/shares/'.$grant['shareId'])->assertOk()->json();
        $this->assertSame('receiver@example.test', $status['pending'][0]['email']);
        $stored = DB::table('signal_participants')->where('share_id', $grant['shareId'])->pluck('email')->all();
        $this->assertNotContains('receiver@example.test', $stored);
        $this->assertNotContains('sender@example.test', $stored);
    }

    public function test_owner_can_unlock_replace_close_and_regenerate(): void
    {
        $this->login('sender');
        $grant = $this->postJson('https://localhost/api/shares')->assertOk()->json();
        $code = $this->signal($grant, 'share_created')->assertOk()->json('result.code');
        $this->postJson('https://localhost/api/shares/join', ['shareId' => $grant['shareId'], 'code' => $code])->assertForbidden();

        $this->login('receiver');
        $join = $this->postJson('https://localhost/api/shares/join', ['shareId' => $grant['shareId'], 'code' => $code])->assertOk()->json();
        $requestId = $this->signal($join, 'share_join', ['code' => $code])->assertOk()->json('result.request_id');
        $this->postJson('https://localhost/api/shares/'.$grant['shareId'].'/action', ['action' => 'close'])->assertForbidden();
        $this->login('sender');
        $owner = $this->postJson('https://localhost/api/shares/'.$grant['shareId'].'/grant', ['role' => 'sender'])->assertOk()->json();
        $this->connect($owner);
        $this->signal($owner, 'share_approved', ['request_id' => $requestId])->assertOk();
        $this->postJson('https://localhost/api/shares/'.$grant['shareId'].'/action', ['action' => 'replace'])->assertOk();
        $this->assertNull(DB::table('signal_shares')->where('id', $grant['shareId'])->value('approved_participant_id'));

        DB::table('signal_shares')->where('id', $grant['shareId'])->update(['locked_at' => now(), 'sas_failures' => 3]);
        $this->postJson('https://localhost/api/shares/'.$grant['shareId'].'/action', ['action' => 'unlock'])->assertOk();
        $this->assertSame(0, (int) DB::table('signal_shares')->where('id', $grant['shareId'])->value('sas_failures'));
        $new = $this->postJson('https://localhost/api/shares/'.$grant['shareId'].'/action', ['action' => 'regenerate'])->assertOk()->json();
        $this->assertNotSame($grant['shareId'], $new['shareId']);
        $this->assertSame('closed', DB::table('signal_shares')->where('id', $grant['shareId'])->value('status'));
        $this->getJson('https://localhost/api/shares/'.$grant['shareId'])->assertOk()
            ->assertJsonPath('completed', false);
        $this->signal($new, 'share_created')->assertOk();
    }

    public function test_unverified_removed_or_expired_login_cannot_use_a_grant(): void
    {
        $this->login('sender');
        $grant = $this->postJson('https://localhost/api/shares')->assertOk()->json();
        $this->signal($grant, 'share_created')->assertOk();
        config(['identity.allowed_emails' => []]);
        $this->signal($grant, 'ping')->assertUnauthorized();
        $this->postJson('https://localhost/api/shares')->assertUnauthorized();
    }

    public function test_unknown_invitations_are_bounded_without_creating_share_rows(): void
    {
        $this->login('receiver');
        for ($i = 0; $i < 30; $i++) {
            $this->postJson('https://localhost/api/shares/join', [
                'shareId' => (string) Str::uuid(), 'code' => 'INVALID',
            ])->assertForbidden();
        }
        $this->postJson('https://localhost/api/shares/join', [
            'shareId' => (string) Str::uuid(), 'code' => 'INVALID',
        ])->assertStatus(429);
        $this->assertSame(0, DB::table('signal_principals')->count());
        $this->assertSame(0, DB::table('signal_join_throttles')->count());
        $this->assertSame(0, DB::table('signal_join_attempts')->count());
    }

    public function test_manifest_gate_requires_the_current_approved_receiver_and_bilateral_confirmation(): void
    {
        $this->login('sender');
        $sender = $this->postJson('https://localhost/api/shares')->assertOk()->json();
        $code = $this->signal($sender, 'share_created')->assertOk()->json('result.code');
        $this->connect($sender);
        $this->login('receiver');
        $receiver = $this->postJson('https://localhost/api/shares/join', [
            'shareId' => $sender['shareId'], 'code' => $code,
        ])->assertOk()->json();
        $requestId = $this->signal($receiver, 'share_join', ['code' => $code])->assertOk()->json('result.request_id');
        $this->connect($receiver);
        $path = 'https://localhost/api/shares/'.$sender['shareId'].'/gate';
        $this->postJson($path, ['negotiation' => 1])->assertForbidden();

        $this->login('sender');
        $sender = $this->postJson('https://localhost/api/shares/'.$sender['shareId'].'/grant', ['role' => 'sender'])->assertOk()->json();
        $this->connect($sender);
        $this->postJson($path, ['negotiation' => 1])->assertForbidden();
        $this->signal($sender, 'share_approved', ['request_id' => $requestId])->assertOk();
        $this->signal($sender, 'sdp_offer', ['negotiation' => 1, 'sdp' => 'offer'])->assertOk();
        $this->signal($sender, 'sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertConflict();

        $this->login('receiver');
        $receiver = $this->postJson('https://localhost/api/shares/'.$sender['shareId'].'/grant', ['role' => 'receiver'])->assertOk()->json();
        $this->signal($receiver, 'sdp_answer', ['negotiation' => 1, 'sdp' => 'answer'])->assertOk();
        $this->postJson($path, ['negotiation' => 1])->assertConflict();
        $this->signal($receiver, 'sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();
        $this->login('sender');
        $sender = $this->postJson('https://localhost/api/shares/'.$sender['shareId'].'/grant', ['role' => 'sender'])->assertOk()->json();
        $this->signal($sender, 'sas_confirm', ['negotiation' => 1, 'confirmed' => true])->assertOk();

        $this->login('receiver');
        $receiver = $this->postJson('https://localhost/api/shares/'.$sender['shareId'].'/grant', ['role' => 'receiver'])->assertOk()->json();
        $this->postJson($path, ['negotiation' => 2])->assertConflict();
        $this->postJson($path, ['negotiation' => 1])->assertOk()->assertJson(['ready' => true]);
        $this->signal($receiver, 'transfer_complete', [], ['Raven-Negotiation' => '1'])->assertOk();
        $this->getJson('https://localhost/api/shares/'.$sender['shareId'])->assertOk()
            ->assertJsonPath('completed', true);
        $this->assertSame(0, DB::table('signal_sessions')->where('status', 'active')->count());
        $this->signal($receiver, 'ping')->assertStatus(410);
    }

    public function test_invitation_list_is_scoped_private_and_expires_without_creating_sessions(): void
    {
        $this->login('sender');
        $grant = $this->postJson('https://localhost/api/shares', ['tailnet' => true])->assertOk()->json();
        $code = $this->signal($grant, 'share_created')->assertOk()->json('result.code');
        $this->connect($grant);
        $this->login('receiver');
        $join = $this->postJson('https://localhost/api/shares/join', ['shareId' => $grant['shareId'], 'code' => $code])->assertOk()->json();
        $requestId = $this->signal($join, 'share_join', ['code' => $code])->assertOk()->json('result.request_id');
        $this->getJson('https://localhost/api/shares')->assertExactJson(['shares' => []]);
        $this->login('sender');
        $sender = $this->postJson('https://localhost/api/shares/'.$grant['shareId'].'/grant', ['role' => 'sender'])->assertOk()->json();
        $this->connect($sender);
        $this->signal($sender, 'share_approved', ['request_id' => $requestId])->assertOk();
        DB::table('signal_shares')->where('id', $grant['shareId'])->update(['locked_at' => now(), 'sas_failures' => 3]);
        $before = DB::table('signal_sessions')->count();
        $list = $this->getJson('https://localhost/api/shares')->assertOk()->json('shares');
        $this->assertCount(1, $list);
        $this->assertTrue($list[0]['locked']);
        $this->assertSame(['shareId', 'role', 'status', 'completed', 'expiresAt', 'locked', 'tailnet', 'approved'], array_keys($list[0]));
        $this->login('receiver');
        $this->getJson('https://localhost/api/shares')->assertJsonPath('shares.0.role', 'receiver');
        $this->login('other');
        $this->getJson('https://localhost/api/shares')->assertExactJson(['shares' => []]);
        DB::table('signal_shares')->where('id', $grant['shareId'])->update(['status' => 'closed', 'completed_negotiation' => 1]);
        $this->login('receiver');
        $this->getJson('https://localhost/api/shares')->assertJsonPath('shares.0.completed', true);
        DB::table('signal_shares')->where('id', $grant['shareId'])->update(['expires_at' => now()->subSecond()]);
        $this->getJson('https://localhost/api/shares')->assertExactJson(['shares' => []]);
        $this->assertSame($before, DB::table('signal_sessions')->count());
    }
}
