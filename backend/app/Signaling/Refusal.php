<?php

namespace App\Signaling;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * Every way in which a request can be refused. A refusal never repeats submitted content.
 */
class Refusal extends RuntimeException
{
    /** @param array<string, int|string> $fields */
    private function __construct(
        public readonly string $category,
        public readonly bool $retryable = false,
        public readonly array $fields = [],
    ) {
        parent::__construct($category);
    }

    public static function malformed(): self
    {
        return new self('malformed');
    }

    public static function unsupportedVersion(): self
    {
        return new self('unsupported_version');
    }

    public static function unauthenticated(): self
    {
        return new self('unauthenticated');
    }

    public static function insecureTransport(): self
    {
        return new self('insecure_transport');
    }

    public static function accessDenied(): self
    {
        return new self('access_denied');
    }

    public static function shareEnded(): self
    {
        return new self('share_ended');
    }

    public static function oversized(): self
    {
        return new self('oversized');
    }

    public static function conflict(string $reason): self
    {
        return new self('state_conflict', false, ['reason' => $reason]);
    }

    /** A limit that waiting can satisfy. */
    public static function limitUntil(string $limit, int $retryAfterMs): self
    {
        return new self('limit_exceeded', true, ['limit' => $limit, 'retry_after_ms' => max(1, $retryAfterMs)]);
    }

    /** A limit that waiting cannot satisfy. */
    public static function limit(string $limit, array $fields = []): self
    {
        return new self('limit_exceeded', false, ['limit' => $limit] + $fields);
    }

    public static function capacity(int $retryAfterMs): self
    {
        return new self('capacity', true, ['retry_after_ms' => $retryAfterMs]);
    }

    public static function replacing(string $claim): self
    {
        return new self('capacity', true, [
            'reason' => 'replacing',
            'claim' => $claim,
            'retry_after_ms' => Protocol::ms('replacing_retry'),
        ]);
    }

    public function status(): int
    {
        return config("signaling.protocol.refusals.{$this->category}");
    }

    /** The detail recorded with the refusal in the operational events. */
    public function detail(): ?string
    {
        return $this->fields['limit'] ?? $this->fields['reason'] ?? null;
    }

    public function render(): JsonResponse
    {
        $headers = ['Cache-Control' => 'no-store'];

        if (isset($this->fields['retry_after_ms'])) {
            $headers['Retry-After'] = (string) (int) ceil($this->fields['retry_after_ms'] / 1000);
        }

        return new JsonResponse(
            ['error' => ['category' => $this->category, 'retryable' => $this->retryable] + $this->fields],
            $this->status(),
            $headers,
        );
    }
}
