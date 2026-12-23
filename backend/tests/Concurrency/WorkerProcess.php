<?php

namespace Tests\Concurrency;

use RuntimeException;

/** One request running in a separate PHP process. */
class WorkerProcess
{
    /** @var resource */
    private $process;

    /** @var array<int, resource> */
    private array $pipes = [];

    private string $output = '';

    private bool $ready = false;

    public ?float $startedAt = null;

    public ?float $finishedAt = null;

    public function __construct(array $job)
    {
        $this->process = proc_open([PHP_BINARY, __DIR__.'/worker.php'], [['pipe', 'r'], ['pipe', 'w'], ['pipe', 'w']], $this->pipes)
            ?: throw new RuntimeException('Could not start a PHP process.');
        stream_set_blocking($this->pipes[1], false);
        stream_set_blocking($this->pipes[2], false);
        fwrite($this->pipes[0], json_encode($job, JSON_THROW_ON_ERROR)."\n");
    }

    public function awaitReady(): void
    {
        $this->waitUntil(fn () => str_starts_with($this->output, "READY\n"), 20);
        $this->output = substr($this->output, 6);
        $this->ready = true;
    }

    public function release(float $at): void
    {
        $this->ready || $this->awaitReady();
        $this->startedAt = $at;
        fwrite($this->pipes[0], sprintf("%.6F\n", $at));
    }

    /** Reads what has arrived so far and notes when the process ends. */
    public function poll(): bool
    {
        $this->output .= stream_get_contents($this->pipes[1]);
        if ($this->finishedAt === null && ! proc_get_status($this->process)['running']) {
            $this->output .= stream_get_contents($this->pipes[1]);
            $this->finishedAt = microtime(true);
        }

        return $this->finishedAt === null;
    }

    public function waitUntil(callable $condition, float $seconds): void
    {
        $limit = microtime(true) + $seconds;
        while (true) {
            $running = $this->poll();
            if ($condition()) {
                return;
            }
            if (! $running || microtime(true) > $limit) {
                throw new RuntimeException('A worker process did not reach the expected point: '.stream_get_contents($this->pipes[2]).' '.substr($this->output, 0, 500));
            }
            usleep(5_000);
        }
    }

    public function finish(float $seconds = 20): self
    {
        $this->waitUntil(fn () => $this->finishedAt !== null, $seconds);

        return $this;
    }

    public function status(): ?int
    {
        $this->poll();
        $line = strstr($this->output, "\n", true);

        return $line === false ? null : json_decode($line, true)['status'];
    }

    public function body(): string
    {
        $this->poll();

        return (string) substr((string) strstr($this->output, "\n"), 1);
    }

    public function json(): array
    {
        return json_decode($this->body(), true, 64, JSON_THROW_ON_ERROR);
    }

    /** Ends the process at once, as when a server worker is killed. */
    public function kill(): void
    {
        if ($this->finishedAt === null) {
            proc_terminate($this->process, 9);
        }
    }

    public function __destruct()
    {
        $this->kill();
        array_map(fn ($pipe) => is_resource($pipe) && fclose($pipe), $this->pipes);
        proc_close($this->process);
    }
}
