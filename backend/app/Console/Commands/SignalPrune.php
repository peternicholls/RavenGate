<?php

namespace App\Console\Commands;

use App\Signaling\Retention;
use Illuminate\Console\Command;

class SignalPrune extends Command
{
    protected $signature = 'signal:prune';

    protected $description = 'Remove expired signaling data. Schedule this every 15 minutes before real data is used';

    public function handle(Retention $retention): int
    {
        $retention->prune();
        $this->info('Expired signaling data has been removed.');

        return self::SUCCESS;
    }
}
