<?php

namespace Tests\Unit\Signaling;

use Tests\TestCase;

/**
 * Every value in shared/signaling-protocol.json must match the documents that define it.
 */
class ProtocolParityTest extends TestCase
{
    private const HTTP = 'specs/002-signaling-control-plane/contracts/http-api.md';

    private const MESSAGES = 'specs/002-signaling-control-plane/contracts/messages.md';

    private const DATA = 'specs/002-signaling-control-plane/data-model.md';

    private const RESEARCH = 'specs/002-signaling-control-plane/research.md';

    private const SPEC = 'specs/002-signaling-control-plane/spec.md';

    private const CONSTITUTION = '.specify/memory/constitution.md';

    private function document(string $path): string
    {
        return (string) file_get_contents(base_path('../'.$path));
    }

    /** Returns the cells of each table row under a heading. */
    private function table(string $path, string $heading): array
    {
        $this->assertSame(1, preg_match('/^#+ '.preg_quote($heading, '/').'\n(.*?)(?=^#+ |\z)/ms', $this->document($path), $section), $heading);
        preg_match_all('/^\|(.+)\|$/m', $section[1], $rows);

        return array_map(fn (string $row) => array_map('trim', explode('|', $row)), $rows[1]);
    }

    private function codes(array $rows, int $column): array
    {
        $found = [];
        foreach ($rows as $row) {
            preg_match_all('/`([^`]+)`/', $row[$column] ?? '', $matches);
            array_push($found, ...$matches[1]);
        }

        return $found;
    }

    public function test_message_types_directions_and_payloads_match(): void
    {
        $documented = [];
        foreach ($this->table(self::MESSAGES, 'Payloads') as [$types, $from, $payload]) {
            preg_match_all('/`(\w+)`/', $types, $names);
            preg_match_all('/"(\w+)":/', $payload, $fields);
            foreach ($names[1] as $index => $name) {
                $documented[$name] = [$fields[1], $from, $index];
            }
        }

        $messages = config('signaling.protocol.messages');
        $this->assertEqualsCanonicalizing(array_keys($messages), array_keys($documented));

        foreach ($messages as $name => $message) {
            [$fields, $from] = $documented[$name];
            $this->assertSame($fields, $message['payload'], $name);
            $this->assertSame(in_array('negotiation', $fields, true), $message['negotiated'], $name);
            $roles = match (true) {
                $name === 'sdp_offer' => ['sender'],
                $name === 'sdp_answer' => ['receiver'],
                $name === 'pong' => ['service'],
                // The service also creates this for superseded requests.
                $name === 'share_rejected' => ['sender', 'service'],
                str_starts_with($from, 'Either') => ['sender', 'receiver'],
                str_contains($from, 'eceiver') => ['receiver'],
                default => [strtolower($from)],
            };
            $this->assertSame($roles, $message['from'], $name);
        }
    }

    public function test_controls_headers_and_reasons_match(): void
    {
        $protocol = config('signaling.protocol');

        $this->assertEqualsCanonicalizing($protocol['controls'], [...$this->codes($this->table(self::MESSAGES, 'Delivery controls'), 0), ...$this->codes(array_filter($this->table('specs/003-beta-launch/contracts/shares.md', 'Comparison controls and limits'), fn ($row) => $row[0] === '`trust_failed`'), 0)]);

        $headers = array_map(fn ($header) => explode(':', $header)[0], $this->codes($this->table(self::HTTP, 'Request headers'), 0));
        $this->assertEqualsCanonicalizing(array_values($protocol['headers']), $headers);

        $rows = array_filter($this->table(self::DATA, '`signal_sessions`'), fn ($row) => $row[0] === '`end_reason`');
        $this->assertSame($protocol['end_reasons'], $this->codes(array_values($rows), 1));

        $rows = array_filter($this->table(self::HTTP, 'Request headers'), fn ($row) => $row[0] === '`Raven-Direct`');
        $this->assertSame($protocol['direct_states'], array_slice($this->codes(array_values($rows), 2), 0, 2));

        foreach ($protocol['leave_reasons'] as $reason) {
            $this->assertStringContainsString("`{$reason}`", $this->document(self::HTTP));
        }
    }

    public function test_refusals_match(): void
    {
        $section = [...$this->table(self::HTTP, 'Refusals'),
            ...$this->table('specs/003-beta-launch/contracts/shares.md', 'Additional signaling limits')];
        $statuses = $limits = $conflicts = [];

        foreach ($section as $row) {
            if (ctype_digit($row[0])) {
                $statuses[trim($row[1], '`')] = (int) $row[0];
            } elseif (count($row) === 4 && in_array($row[1], ['true', 'false'], true)) {
                $limits[trim($row[0], '`')] = ['retryable' => $row[1] === 'true'];
            } elseif (count($row) === 3 && str_starts_with($row[0], '`') && $row[0] !== '`reason`' && $row[0] !== '`limit`') {
                $conflicts[] = trim($row[0], '`');
            }
        }

        $this->assertEqualsCanonicalizing(config('signaling.protocol.refusals'), $statuses);
        $this->assertSame(array_keys(config('signaling.protocol.refusals')), array_keys($statuses));
        $this->assertSame(config('signaling.protocol.limit_names'), $limits);
        $this->assertSame(config('signaling.protocol.state_conflict_reasons'), $conflicts);
    }

    public function test_every_number_matches_its_source(): void
    {
        $sources = [
            'limits' => [
                'message_bytes' => [8192, self::MESSAGES, '| Complete message | 8,192 bytes |'],
                'candidate_bytes' => [512, self::MESSAGES, '| Candidate | 512 bytes |'],
                'candidates_per_message' => [20, self::MESSAGES, '| Candidate batch | 20 items |'],
                'messages_per_minute' => [60, self::SPEC, 'each session to 60 messages per minute'],
                'candidates_per_participant' => [200, self::DATA, '| `candidates_used` | 0–200; never reset |'],
                'sessions_per_principal' => [3, self::SPEC, 'each user to three concurrent sessions'],
                'stream_openings_per_minute' => [10, self::HTTP, 'More than 10 openings in a minute'],
                'join_attempts_per_hour' => [5, self::SPEC, 'five per targeted share per network address per hour'],
                'join_backoff_after_failures' => [5, self::DATA, 'where `n` is at least 5'],
                'share_lock_failures_per_hour' => [20, self::SPEC, 'after 20 failed joins across all addresses within one hour'],
                'poll_items' => [50, self::HTTP, 'at most 50 items'],
                'prune_batch' => [100, self::DATA, 'batches of up to 100 rows'],
                'active_shares_per_principal' => [10, 'specs/003-beta-launch/contracts/shares.md', '| `active_shares_per_principal` | 10 |'],
                'creations_per_hour' => [50, 'specs/003-beta-launch/contracts/shares.md', '| `creations_per_hour` | 50 |'],
                'previews_per_principal_per_minute' => [30, 'specs/003-beta-launch/contracts/shares.md', '| `previews_per_principal_per_minute` | 30 |'],
                'previews_per_address_per_minute' => [60, 'specs/003-beta-launch/contracts/shares.md', '| `previews_per_address_per_minute` | 60 |'],
                'sas_failures' => [3, 'specs/003-beta-launch/contracts/shares.md', '| `sas_failures` | 3 |'],
            ],
            'times' => [
                'sas_wait_ms' => [600_000, 'specs/003-beta-launch/contracts/shares.md', '| `sas_wait_ms` | 600000 |'],
                'stream_min_ms' => [25_000, self::HTTP, 'random 25–55 seconds'],
                'stream_max_ms' => [55_000, self::HTTP, 'random 25–55 seconds'],
                'stream_comment_ms' => [1_000, self::HTTP, 'A comment is sent at least every second'],
                'stream_check_ms' => [250, self::HTTP, 'at least every 250 ms'],
                'contact_refresh_ms' => [10_000, self::DATA, 'at least every 10 seconds by a live stream'],
                'poll_wait_ms' => [8_000, self::HTTP, 'Waits up to 8 seconds'],
                'already_connected_retry_ms' => [2_000, self::HTTP, '`retry_after_ms: 2000`'],
                'capacity_retry_min_ms' => [10_000, self::HTTP, 'a retry time of 10–15 seconds'],
                'capacity_retry_max_ms' => [15_000, self::HTTP, 'a retry time of 10–15 seconds'],
                'replacing_retry_ms' => [500, self::HTTP, '`retry_after_ms: 500`'],
                'claim_ms' => [5_000, self::DATA, '`expires_at`, 5 seconds ahead'],
                'connection_grace_ms' => [3_000, self::DATA, 'Latest possible end, plus 3 seconds'],
                'request_limit_ms' => [60_000, self::CONSTITUTION, 'PHP `max_execution_time` set to 60s'],
                'reconnection_ms' => [120_000, self::DATA, '| Session starts, or any contact | 2 minutes from now'],
                'direct_ping_ms' => [60_000, self::HTTP, 'When to check in again; at present 60,000'],
                'direct_period_ms' => [600_000, self::DATA, '| `connected` accepted | 10 minutes from now |'],
                'message_retention_ms' => [600_000, self::DATA, 'Never delivered more than 10 minutes after acceptance'],
                'share_lifetime_ms' => [86_400_000, self::DATA, '24 hours after creation'],
                'join_backoff_first_ms' => [30_000, self::DATA, '`30 × 2^(n − 5)` seconds, up to 3,600'],
                'join_backoff_max_ms' => [3_600_000, self::DATA, '`30 × 2^(n − 5)` seconds, up to 3,600'],
                'join_window_ms' => [3_600_000, self::DATA, '| Join attempts | 1 hour |'],
                'join_backoff_reset_ms' => [86_400_000, self::DATA, '24 hours after the last attempt'],
                'rate_window_ms' => [60_000, self::DATA, 'Used for the 60-second count'],
                'send_retry_first_ms' => [500, self::HTTP, 'from 0.5 to 15 seconds'],
                'send_retry_max_ms' => [15_000, self::HTTP, 'from 0.5 to 15 seconds'],
                'send_deadline_ms' => [120_000, self::HTTP, 'until 2 minutes after the first send'],
                'acknowledge_after_ms' => [10_000, self::RESEARCH, 'sends a `ping` if 10 seconds pass with something unacknowledged'],
            ],
            'client' => [
                'send_retry_jitter' => [0.2, self::RESEARCH, 'vary randomly by 20%'],
                'failed_recoveries' => [3, self::MESSAGES, 'After three failed recoveries in a row'],
            ],
        ];

        foreach ($sources as $group => $expected) {
            $actual = config("signaling.protocol.{$group}");
            $this->assertEqualsCanonicalizing(array_keys($expected), array_keys($actual));

            foreach ($expected as $name => [$value, $path, $text]) {
                $this->assertSame($value, $actual[$name], $name);
                $this->assertStringContainsString($text, $this->document($path), $name);
            }
        }
    }

    public function test_limits_match_the_constitution(): void
    {
        $constitution = $this->document(self::CONSTITUTION);
        $limits = config('signaling.protocol.limits');

        foreach ([
            "| Join attempts per share code per IP per hour | {$limits['join_attempts_per_hour']} |",
            "| Share lock (brute-force) | {$limits['share_lock_failures_per_hour']} failed joins across all IPs within 1 hour |",
            "| Signaling message rate | {$limits['messages_per_minute']} messages/minute per session |",
            "ICE candidate messages ≤ {$limits['candidate_bytes']} bytes; batch max {$limits['candidates_per_message']} candidates",
            'SDP offer/answer ≤ 8 KB',
            'SSE stream lifetime capped at 25–55 seconds (randomized). Max one SSE stream per user/share.',
        ] as $text) {
            $this->assertStringContainsString($text, $constitution);
        }

        $this->assertMatchesRegularExpression('/ICE candidates[^|]*\| '.$limits['candidates_per_participant'].'\b/i', $constitution);
        $this->assertMatchesRegularExpression('/oncurrent[^|]*sessions[^|]*\| '.$limits['sessions_per_principal'].'\b/i', $constitution);
    }
}
