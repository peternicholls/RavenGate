<?php

namespace App\Signaling;

use App\Models\Signaling\Message;
use App\Signaling\Enums\MessageKind;

/** One delivered item. Streams and polls send the same JSON. */
final readonly class Item
{
    public function __construct(
        public ?int $position,
        public ?int $previousPosition,
        public MessageKind $kind,
        public string $body,
    ) {}

    public static function stored(Message $message): self
    {
        return new self($message->position, $message->previous_position, $message->kind, $message->body);
    }

    /** A control that is made when it is needed and not stored. */
    public static function control(array $body, ?int $position = null): self
    {
        return new self($position, null, MessageKind::Control, self::encode($body));
    }

    public static function encode(array $body): string
    {
        return json_encode($body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    /** The body is inserted as stored text, so a peer's envelope is never rewritten. */
    public function toJson(): string
    {
        return sprintf(
            '{"position":%s,"previous_position":%s,"kind":"%s","body":%s}',
            $this->position ?? 'null',
            $this->previousPosition ?? 'null',
            $this->kind->value,
            $this->body,
        );
    }
}
