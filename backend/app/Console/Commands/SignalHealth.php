<?php

namespace App\Console\Commands;

use App\Signaling\HealthReport;
use Illuminate\Console\Command;

class SignalHealth extends Command
{
    protected $signature = 'signal:health
        {--minutes=15 : How far back to count events}
        {--json : Print the figures as JSON}';

    protected $description = 'Show how the signaling service is doing';

    private const LABELS = [
        'signed_in' => 'Sign-ins',
        'sign_in_refused' => 'Sign-ins refused',
        'signed_out' => 'Sign-outs',
        'share_created' => 'Shares created',
        'share_approved' => 'Join requests approved',
        'share_rejected' => 'Join requests rejected',
        'share_closed' => 'Shares closed',
        'share_unlocked' => 'Shares unlocked',
        'sas_mismatch' => 'Short code mismatches',
        'sas_timeout' => 'Short code comparisons timed out',
        'transfer_gate_opened' => 'Transfer gates opened',
        'stream_opened' => 'Streams opened',
        'stream_closed' => 'Streams closed',
        'reconnected' => 'Reconnections',
        'replaced' => 'Replaced by a newer stream',
        'moved_to_polling' => 'Moves to polling',
        'participant_timed_out' => 'People who timed out',
        'resynchronised' => 'Resynchronisations',
        'direct_connected' => 'Direct connections reported',
        'direct_lost' => 'Direct connections reported lost',
        'transfer_completed' => 'Completion reports accepted',
        'refused' => 'Requests refused',
    ];

    public function handle(HealthReport $health): int
    {
        $minutes = filter_var($this->option('minutes'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 10_080]]);
        if ($minutes === false) {
            $this->error('--minutes must be a whole number from 1 to 10080 (one week).');

            return self::FAILURE;
        }

        $report = $health->since($minutes);
        if ($this->option('json')) {
            $this->line((string) json_encode($report));

            return self::SUCCESS;
        }

        ['capacity' => $capacity, 'shares' => $shares, 'events' => $events, 'cleanup' => $cleanup] = $report;
        $used = $capacity['streams'] + $capacity['polls'] + $capacity['closing'];

        $this->info('Now');
        $this->table([], [
            ['Connections held', "{$used} of {$capacity['places']} ({$capacity['workers']} workers, {$capacity['reserved']} kept free)"],
            ['  streams / polls / closing', "{$capacity['streams']} / {$capacity['polls']} / {$capacity['closing']}"],
            ['  waiting to replace a stream', $capacity['waiting_claims']],
            ['Open shares', $shares['open']],
            ['  locked against new joins', $shares['locked']],
            ['People present', $shares['people_present']],
            ['  stepped back, using no connection', $shares['stepped_back']],
            ['Expired messages not yet removed', $cleanup['expired_messages']],
        ]);

        $this->info("Last {$minutes} ".($minutes === 1 ? 'minute' : 'minutes'));
        $rows = [];
        foreach ($events as $event => ['total' => $total, 'reasons' => $reasons]) {
            $rows[] = [self::LABELS[$event], $total];
            foreach ($reasons as $reason => $number) {
                $rows[] = ["  {$reason}", $number];
            }
        }
        $this->table([], $rows);

        if ($used >= $capacity['places']) {
            $this->warn('Every connection place is taken. New connections are being asked to wait.');
        }
        if ($cleanup['overdue']) {
            $this->warn('Expired messages have not been removed on time. Check that signal:prune is scheduled every 15 minutes.');
        }

        return self::SUCCESS;
    }
}
