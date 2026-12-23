<?php

namespace Tests\Concurrency\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ApprovalRaceTest extends SignalingConcurrencyTestCase
{
    public function test_two_approvals_at_once_admit_one_receiver(): void
    {
        for ($round = 0; $round < 5; $round++) {
            $this->share = (string) Str::uuid();
            $code = $this->openShare("ann{$round}");
            $requests = [$this->joinShare("bob{$round}", $code), $this->joinShare("cat{$round}", $code)];

            $workers = $this->together(array_map(
                fn (string $id) => $this->message("ann{$round}", 'sender', 'share_approved', ['request_id' => $id]),
                $requests,
            ));
            $statuses = array_map(fn ($worker) => $worker->finish()->status(), $workers);
            sort($statuses);

            $this->assertSame([200, 409], $statuses);
            $states = DB::table('signal_participants')->where('share_id', $this->share)->where('role', 'receiver')->pluck('request_status')->sort()->values()->all();
            $this->assertSame(['approved', 'superseded'], $states);
        }
    }
}
