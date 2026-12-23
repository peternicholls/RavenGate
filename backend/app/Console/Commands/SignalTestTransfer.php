<?php

namespace App\Console\Commands;

use App\Models\Signaling\Share;
use App\Signaling\Identifier;
use App\Signaling\TransferGate;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class SignalTestTransfer extends Command
{
    protected $signature = 'signal:test-transfer {share : The share whose peers have both confirmed}';

    protected $description = 'Open the transfer gate for a synthetic test';

    public function handle(TransferGate $gate): int
    {
        $settings = config('signaling.test_principals');
        if (! $settings['enabled'] || ! in_array($this->laravel->environment(), $settings['environments'], true)) {
            $this->error('This command works only where test principals are allowed.');

            return self::FAILURE;
        }

        $opened = DB::transaction(function () use ($gate) {
            $share = Share::query()->lockForUpdate()->find(Identifier::uuid($this->argument('share')));

            return $share !== null && $gate->open($share);
        });
        $opened ? $this->info('The transfer gate is open.') : $this->error('Both peers must confirm the current attempt first.');

        return $opened ? self::SUCCESS : self::FAILURE;
    }
}
