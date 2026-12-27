<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PrivateSessionTest extends TestCase
{
    use RefreshDatabase;

    public function test_database_sessions_do_not_store_request_identifiers_or_plaintext(): void
    {
        config(['session.driver' => 'database', 'session.encrypt' => true]);

        $this->withSession(['sensitive' => 'private-session-value'])
            ->withHeader('User-Agent', 'private-agent')
            ->withServerVariables(['REMOTE_ADDR' => '192.0.2.12'])
            ->getJson('/api/session')->assertOk();

        $record = DB::table('sessions')->first();
        $this->assertNotNull($record);
        $this->assertNull($record->ip_address);
        $this->assertNull($record->user_agent);
        $this->assertNull($record->user_id);
        $this->assertSame(900, $record->purge_at - $record->last_activity);
        $this->assertStringNotContainsString('private-session-value', base64_decode($record->payload));
    }

    public function test_authenticated_session_writes_the_original_expiry_for_cleanup(): void
    {
        config(['session.driver' => 'database', 'session.encrypt' => true,
            'identity.issuer' => 'https://issuer.example', 'identity.allowed_emails' => ['person@example.test']]);
        $now = time();
        $this->withSession(['raven.identity' => [
            'issuer' => 'https://issuer.example', 'subject' => 'abc', 'email' => 'person@example.test',
            'authenticated_at' => $now, 'expires_at' => $now + 5400,
        ]])->getJson('/api/session')->assertJsonPath('user.email', 'person@example.test');
        $this->assertSame($now + 5400, (int) DB::table('sessions')->value('purge_at'));
    }
}
