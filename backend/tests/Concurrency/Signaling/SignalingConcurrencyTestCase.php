<?php

namespace Tests\Concurrency\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Concurrency\ConcurrencyTestCase;

/** Prepares shares directly in this process, so that only the race itself needs others. */
abstract class SignalingConcurrencyTestCase extends ConcurrencyTestCase
{
    protected function envelope(string $type, array $payload = [], array $changes = []): string
    {
        return (string) json_encode(array_merge([
            'type' => $type, 'version' => 1, 'msg_id' => (string) Str::uuid(), 'timestamp' => 1,
            'share_id' => $this->share, 'payload' => (object) $payload,
        ], $changes));
    }

    protected function message(string $subject, string $role, string $type, array $payload = [], array $changes = [], string $address = '192.0.2.1'): array
    {
        return $this->job('POST', 'messages', $this->token($subject, $role), [], $this->envelope($type, $payload, $changes), $address);
    }

    protected function connection(string $method, string $subject, string $role, array $headers = []): array
    {
        return $this->job('GET', $method, $this->token($subject, $role), ['Raven-Share' => $this->share] + $headers);
    }

    protected function here(array $job): TestResponse
    {
        $server = ['REMOTE_ADDR' => $job['address'], 'CONTENT_TYPE' => 'application/json'];
        foreach ($job['headers'] as $name => $value) {
            $server['HTTP_'.strtoupper(str_replace('-', '_', $name))] = $value;
        }

        return $this->call($job['method'], 'https://localhost'.$job['path'], [], [], [], $server, $job['body']);
    }

    /** Creates a share with a connected sender and returns its join code. */
    protected function openShare(string $subject): string
    {
        $code = $this->here($this->message($subject, 'sender', 'share_created'))->assertOk()->json('result.code');
        $this->here($this->connection('poll', $subject, 'sender'))->assertOk();

        return $code;
    }

    protected function joinShare(string $subject, string $code): string
    {
        return $this->here($this->message($subject, 'receiver', 'share_join', ['code' => $code]))->assertOk()->json('result.request_id');
    }

    /** Creates a share with an approved pair. */
    protected function openPair(string $sender = 'ann', string $receiver = 'bob'): void
    {
        $request = $this->joinShare($receiver, $this->openShare($sender));
        $this->here($this->message($sender, 'sender', 'share_approved', ['request_id' => $request]))->assertOk();
    }

    protected function share(): object
    {
        return DB::table('signal_shares')->where('id', $this->share)->first();
    }
}
