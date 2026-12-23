<?php

namespace Tests\Unit\Signaling;

use App\Signaling\EventLogger;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use RuntimeException;
use Tests\TestCase;

class RedactionTest extends TestCase
{
    private const MARKER = 'MARKER-7f3a91';

    private string $log;

    protected function setUp(): void
    {
        parent::setUp();
        $this->log = (string) tempnam(sys_get_temp_dir(), 'ravengate-log');
        config([
            'logging.default' => 'signaling',
            'logging.channels.signaling.handler_with.stream' => $this->log,
        ]);
        Log::forgetChannel('signaling');
    }

    protected function tearDown(): void
    {
        @unlink($this->log);
        parent::tearDown();
    }

    private function logged(): string
    {
        return (string) file_get_contents($this->log);
    }

    public function test_exceptions_are_logged_by_class_only(): void
    {
        Route::post('/failing/{kind}', fn (string $kind) => $kind === 'query'
            ? DB::select('select * from missing_table where body = ?', [self::MARKER])
            : throw new RuntimeException(self::MARKER, 0, new RuntimeException('previous '.self::MARKER)));

        foreach (['query', 'other'] as $kind) {
            $this->call('POST', "https://localhost/failing/{$kind}?q=".self::MARKER, ['body' => self::MARKER], [], [], [
                'HTTP_AUTHORIZATION' => 'Bearer '.self::MARKER, 'HTTP_X_ANY' => self::MARKER,
            ])->assertStatus(500);
        }

        $this->assertStringContainsString('Illuminate\\\\Database\\\\QueryException', $this->logged());
        $this->assertStringContainsString('RuntimeException', $this->logged());
        $this->assertStringNotContainsString(self::MARKER, $this->logged());
        $this->assertStringNotContainsString('missing_table', $this->logged());
        $this->assertStringNotContainsString('#0', $this->logged());
    }

    public function test_only_listed_fields_and_plain_values_are_written(): void
    {
        $this->app->make(EventLogger::class)->write('refused', [
            'reason' => 'malformed',
            'method' => 'poll',
            'body' => self::MARKER,
            'address' => '203.0.113.9',
            'share_hash' => self::MARKER,
        ]);
        $this->app->make(EventLogger::class)->write(self::MARKER, ['reason' => self::MARKER]);

        $this->assertStringContainsString('malformed', $this->logged());
        $this->assertStringContainsString('poll', $this->logged());
        $this->assertStringNotContainsString(self::MARKER, $this->logged());
        $this->assertStringNotContainsString('203.0.113.9', $this->logged());
        $this->assertStringNotContainsString('body', $this->logged());
    }

    public function test_the_channel_redacts_anything_written_to_it_directly(): void
    {
        Log::error('failed with '.self::MARKER, ['exception' => new RuntimeException(self::MARKER), 'code' => self::MARKER]);

        $this->assertNotSame('', $this->logged());
        $this->assertStringNotContainsString(self::MARKER, $this->logged());
    }

    public function test_refused_signaling_requests_leave_no_trace_of_their_content(): void
    {
        $this->call('POST', 'https://localhost/signal/messages', [], [], [], [
            'HTTP_AUTHORIZATION' => 'Bearer '.self::MARKER, 'HTTP_RAVEN_SHARE' => self::MARKER,
            'HTTP_RAVEN_DIRECT' => self::MARKER, 'HTTP_RAVEN_NEGOTIATION' => self::MARKER,
        ], '{"payload":"'.self::MARKER.'"}')->assertStatus(401)->assertDontSee(self::MARKER);

        $this->assertStringNotContainsString(self::MARKER, $this->logged());
    }
}
