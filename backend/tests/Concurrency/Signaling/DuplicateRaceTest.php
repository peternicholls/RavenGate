<?php

namespace Tests\Concurrency\Signaling;

use Illuminate\Support\Facades\DB;

class DuplicateRaceTest extends SignalingConcurrencyTestCase
{
    public function test_the_same_message_sent_at_once_is_accepted_once(): void
    {
        $this->openPair();
        $before = DB::table('signal_messages')->count();
        $workers = $this->together(array_fill(0, 6, $this->message('ann', 'sender', 'sdp_offer', ['negotiation' => 1, 'sdp' => 'x'], ['msg_id' => '3f0c1c2e-5a64-4d43-8a4e-0f6d8ff1a001'])));

        $duplicates = array_map(fn ($worker) => $worker->finish()->json()['duplicate'], $workers);
        sort($duplicates);
        $this->assertSame([false, true, true, true, true, true], $duplicates);
        $this->assertSame($before + 1, DB::table('signal_messages')->count());
    }

    public function test_the_same_share_created_at_once_makes_one_share(): void
    {
        $workers = $this->together([
            ...array_fill(0, 3, $this->message('ann', 'sender', 'share_created', [], ['msg_id' => '3f0c1c2e-5a64-4d43-8a4e-0f6d8ff1a001'])),
            ...array_fill(0, 3, $this->message('eve', 'sender', 'share_created')),
        ]);
        $statuses = array_count_values(array_map(fn ($worker) => $worker->finish()->status(), $workers));
        $this->assertSame([200 => 3, 403 => 3], array_replace([200 => 0, 403 => 0], $statuses));
        $this->assertSame(1, DB::table('signal_shares')->count());
    }

    public function test_an_identifier_is_remembered_after_its_message_is_deleted(): void
    {
        $this->openPair();
        $job = $this->message('ann', 'sender', 'sdp_offer', ['negotiation' => 1, 'sdp' => 'x']);
        $this->here($job)->assertOk();
        DB::table('signal_messages')->delete();

        foreach ($this->together([$job, $job]) as $worker) {
            $this->assertTrue($worker->finish()->json()['duplicate']);
        }
        $this->assertSame(0, DB::table('signal_messages')->count());
    }
}
