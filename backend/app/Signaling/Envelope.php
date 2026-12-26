<?php

namespace App\Signaling;

use Illuminate\Support\Str;
use JsonException;
use stdClass;

/** A checked signaling message, with the exact text that the peer will receive. */
final readonly class Envelope
{
    private function __construct(
        public string $type,
        public string $msgId,
        public string $shareId,
        public stdClass $payload,
        public string $raw,
    ) {}

    /** The checks run in the documented order: JSON, version, then fields. */
    public static function parse(string $raw): self
    {
        try {
            // Objects stay objects, so that {} and [] remain different.
            $message = json_decode($raw, false, 32, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw Refusal::malformed();
        }

        if (! $message instanceof stdClass) {
            throw Refusal::malformed();
        }
        if (is_int($message->version ?? null) && $message->version !== Protocol::version()) {
            throw Refusal::unsupportedVersion();
        }

        $msgId = Identifier::uuid($message->msg_id ?? null);
        $shareId = Identifier::uuid($message->share_id ?? null);
        $definition = is_string($message->type ?? null) ? Protocol::message($message->type) : null;

        if (! self::hasExactly($message, config('signaling.protocol.envelope_fields'))
            || ! is_int($message->version) || $msgId === null || $shareId === null || $definition === null
            || ! is_int($message->timestamp) || $message->timestamp < 0
            || ! $message->payload instanceof stdClass || ! self::hasExactly($message->payload, $definition['payload'])) {
            throw Refusal::malformed();
        }

        foreach ($definition['payload'] as $field) {
            self::checkField($field, $message->payload->{$field});
        }

        return new self($message->type, $msgId, $shareId, $message->payload, $raw);
    }

    /** Creates a message sent by the service itself. */
    public static function fromService(string $type, string $shareId, array $payload, Clock $clock): string
    {
        return Item::encode(self::serviceFields($type, $shareId, $payload, $clock));
    }

    public static function serviceFields(string $type, string $shareId, array $payload, Clock $clock): array
    {
        return [
            'type' => $type,
            'version' => Protocol::version(),
            'msg_id' => (string) Str::uuid(),
            'timestamp' => (int) $clock->now()->getTimestampMs(),
            'share_id' => $shareId,
            'payload' => (object) $payload,
        ];
    }

    private static function hasExactly(stdClass $object, array $fields): bool
    {
        $present = array_map(strval(...), array_keys(get_object_vars($object)));

        return count($present) === count($fields) && array_diff($fields, $present) === [];
    }

    private static function checkField(string $field, mixed $value): void
    {
        $valid = match ($field) {
            'request_id' => Identifier::uuid($value) !== null,
            'code' => is_string($value) && $value !== '' && strlen($value) <= 64,
            'negotiation' => is_int($value) && $value >= 1,
            'sdp' => is_string($value) && $value !== '',
            'confirmed' => is_bool($value),
            'candidates' => is_array($value) && $value !== [],
        };
        if (! $valid) {
            throw Refusal::malformed();
        }
        if ($field === 'candidates') {
            self::checkCandidates($value);
        }
    }

    private static function checkCandidates(array $candidates): void
    {
        foreach ($candidates as $candidate) {
            if (! $candidate instanceof stdClass) {
                throw Refusal::malformed();
            }
        }
        if (count($candidates) > Protocol::limit('candidates_per_message')) {
            throw Refusal::oversized();
        }
        foreach ($candidates as $candidate) {
            if (strlen((string) json_encode($candidate, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_LINE_TERMINATORS)) > Protocol::limit('candidate_bytes')) {
                throw Refusal::oversized();
            }
        }
    }
}
