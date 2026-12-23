<?php

namespace App\Signaling;

/** Typed access to shared/signaling-protocol.json. */
final class Protocol
{
    public static function limit(string $name): int
    {
        return config("signaling.protocol.limits.{$name}") ?? throw new \LogicException("Unknown limit {$name}.");
    }

    /** A time value in milliseconds. */
    public static function ms(string $name): int
    {
        return config("signaling.protocol.times.{$name}_ms") ?? throw new \LogicException("Unknown time {$name}.");
    }

    public static function version(): int
    {
        return config('signaling.protocol.version');
    }

    /** @return array{from: list<string>, payload: list<string>, negotiated: bool}|null */
    public static function message(string $type): ?array
    {
        return config('signaling.protocol.messages')[$type] ?? null;
    }
}
