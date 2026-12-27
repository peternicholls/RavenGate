<?php

namespace Tests\Feature;

use App\Http\Middleware\SignalSession;
use App\Identity\IdentitySession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class ReadOnlySignalSessionTest extends TestCase
{
    use RefreshDatabase;

    public function test_signal_requests_never_refresh_session_or_set_cookie(): void
    {
        config([
            'session.driver' => 'database', 'session.encrypt' => true,
            'signaling.test_principals.enabled' => false,
            'identity.issuer' => 'https://issuer.example/',
            'identity.allowed_emails' => ['tester@example.test'],
        ]);
        $now = time();
        $this->withSession(['raven.identity' => [
            'issuer' => 'https://issuer.example/', 'subject' => 'subject', 'email' => 'tester@example.test',
            'authenticated_at' => $now, 'expires_at' => $now + 1000,
        ]])->getJson('/api/session')->assertOk();

        $id = app('session.store')->getId();
        $before = (array) DB::table('sessions')->where('id', $id)->first();
        $this->assertSame($now + 1000, (int) $before['purge_at']);
        Route::middleware(SignalSession::class)->get('/test-readonly-session', fn (Request $request) => response()->json(['authenticated' => IdentitySession::current($request) !== null]));

        $response = $this->withCookie(config('session.cookie'), $id)->getJson('/test-readonly-session')
            ->assertOk()->assertJson(['authenticated' => true]);
        $this->assertSame([], $response->headers->getCookies());
        $this->assertSame($before, (array) DB::table('sessions')->where('id', $id)->first());

        DB::table('sessions')->where('id', $id)->delete();
        // Simulate a fresh PHP request after the session was revoked.
        app('session')->forgetDrivers();
        app()->forgetInstance('session.store');
        $this->withCookie(config('session.cookie'), $id)->getJson('/test-readonly-session')
            ->assertOk()->assertJson(['authenticated' => false]);
        $this->assertSame(0, DB::table('sessions')->count());
    }
}
