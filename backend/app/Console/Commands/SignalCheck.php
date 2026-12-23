<?php

namespace App\Console\Commands;

use App\Signaling\ConfigurationCheck;
use Illuminate\Console\Command;

class SignalCheck extends Command
{
    protected $signature = 'signal:check';

    protected $description = 'Check that the signaling settings are safe to run';

    public function handle(ConfigurationCheck $check): int
    {
        $problems = $check->servingProblems();
        foreach ($problems as $problem) {
            $this->error($problem);
        }
        if ($problems === []) {
            $this->info('The signaling settings are safe.');
        }

        return $problems === [] ? self::SUCCESS : self::FAILURE;
    }
}
