<?php

namespace Tests\Support;

use App\Signaling\Clock;
use Carbon\CarbonImmutable;
use Closure;

/**
 * A clock that moves only when told to. Sleeping moves it at once, so a stream's whole life
 * runs in milliseconds.
 */
class FakeClock extends Clock
{
    private CarbonImmutable $now;

    /** @var list<array{CarbonImmutable, Closure}> */
    private array $scheduled = [];

    public function __construct(string $start = '2027-01-01 12:00:00.123456')
    {
        $this->now = CarbonImmutable::parse($start, 'UTC');
    }

    public function now(): CarbonImmutable
    {
        return $this->now;
    }

    public function sleep(int $milliseconds): void
    {
        $this->advance($milliseconds);
    }

    /** Runs the callback while a held request sleeps, once this much time has passed. */
    public function after(int $milliseconds, Closure $callback): void
    {
        $this->scheduled[] = [$this->now->addMilliseconds($milliseconds), $callback];
    }

    public function advance(int $milliseconds): void
    {
        $this->now = $this->now->addMilliseconds($milliseconds);

        foreach ($this->scheduled as $index => [$due, $callback]) {
            if ($due <= $this->now) {
                unset($this->scheduled[$index]);
                $callback();
            }
        }
    }
}
