<?php

namespace Tests\Support;

use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** One synthetic user of a share, with the position they have applied. */
class Peer
{
    public ?int $position = null;

    public ?string $requestId = null;

    public string $address = '192.0.2.10';

    /** @var array<string, mixed> */
    public array $claims = [];

    /** @param \Closure(self, string, string, array, string): TestResponse $transport */
    public function __construct(
        public readonly string $subject,
        public readonly string $role,
        public readonly string $share,
        private readonly \Closure $transport,
    ) {}

    public function envelope(string $type, array|object $payload = [], array $changes = []): string
    {
        return (string) json_encode(array_merge([
            'type' => $type,
            'version' => 1,
            'msg_id' => (string) Str::uuid(),
            'timestamp' => 1_798_000_000_000,
            'share_id' => $this->share,
            'payload' => (object) $payload,
        ], $changes), JSON_UNESCAPED_SLASHES);
    }

    public function send(string $type, array|object $payload = [], array $headers = [], array $changes = []): TestResponse
    {
        return $this->sendRaw($this->envelope($type, $payload, $changes), $headers);
    }

    public function sendRaw(string $body, array $headers = []): TestResponse
    {
        return ($this->transport)($this, 'POST', '/signal/messages', $headers, $body);
    }

    public function connect(string $method, array $headers = []): TestResponse
    {
        if ($this->position !== null) {
            $headers += ['Last-Event-ID' => (string) $this->position];
        }

        return ($this->transport)($this, 'GET', "/signal/{$method}", $headers + ['Raven-Share' => $this->share], '');
    }

    /** Connects once, applies what arrives and returns it. */
    public function receive(string $method = 'poll', array $headers = []): array
    {
        $response = $this->connect($method, $headers);
        $response->assertOk();
        $items = $method === 'poll' ? $response->json('items') : self::events($response->streamedContent());

        foreach ($items as $item) {
            $this->position = $item['position'] ?? $this->position;
        }

        return $items;
    }

    public function leave(array $headers = []): TestResponse
    {
        return ($this->transport)($this, 'POST', '/signal/leave', $headers + ['Raven-Share' => $this->share], '');
    }

    /** Reads an event stream as a browser client would. */
    public static function events(string $stream): array
    {
        $items = [];
        foreach (explode("\n\n", $stream) as $block) {
            $data = [];
            $id = null;
            foreach (explode("\n", $block) as $line) {
                if (str_starts_with($line, 'data: ')) {
                    $data[] = substr($line, 6);
                } elseif (str_starts_with($line, 'id: ')) {
                    $id = (int) substr($line, 4);
                }
            }
            if ($data !== []) {
                $item = json_decode(implode("\n", $data), true, 64, JSON_THROW_ON_ERROR);
                if ($item['position'] !== $id) {
                    throw new \RuntimeException('The event id does not match the position.');
                }
                $items[] = $item;
            }
        }

        return $items;
    }

    /** @return list<string> */
    public static function types(array $items): array
    {
        return array_map(fn (array $item) => $item['body']['type'], $items);
    }
}
