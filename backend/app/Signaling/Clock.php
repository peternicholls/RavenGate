<?php

namespace App\Signaling;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * The only source of the current time. Tests replace it to control timeouts and waiting.
 */
class Clock
{
    public function now(): CarbonImmutable
    {
        return CarbonImmutable::now('UTC');
    }

    public function sleep(int $milliseconds): void
    {
        usleep(max(0, $milliseconds) * 1000);
    }

    /** Formats a time for a query condition without losing its microseconds. */
    public static function sql(CarbonInterface $time): string
    {
        return $time->format('Y-m-d H:i:s.u');
    }

    /** Whole milliseconds from one time to another, rounded up so that waiting is never too short. */
    public static function millisecondsUntil(CarbonInterface $from, CarbonInterface $to): int
    {
        $microseconds = ($to->getTimestamp() - $from->getTimestamp()) * 1_000_000 + ($to->micro - $from->micro);

        return (int) max(0, ceil($microseconds / 1000));
    }
}
