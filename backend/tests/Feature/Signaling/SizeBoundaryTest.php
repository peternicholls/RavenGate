<?php

namespace Tests\Feature\Signaling;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\Peer;

class SizeBoundaryTest extends SignalingTestCase
{
    /** An offer whose whole body has exactly this many bytes. */
    private function offerOf(Peer $peer, int $bytes, string $character): string
    {
        $empty = $peer->envelope('sdp_offer', ['negotiation' => 1, 'sdp' => 'MARK']);
        $left = $bytes - strlen($empty) + 4;
        $text = str_repeat($character, intdiv($left, strlen($character)));
        $body = str_replace('MARK', str_pad($text, $left, 'x'), $empty);
        $this->assertSame($bytes, strlen($body));

        return $body;
    }

    /** A candidate whose compact form has exactly this many bytes. */
    private static function candidateOf(int $bytes, string $character = 'x'): array
    {
        $left = $bytes - strlen('{"candidate":""}');

        return ['candidate' => str_pad(str_repeat($character, intdiv($left, strlen($character))), $left, 'x')];
    }

    private function candidates(Peer $peer, array $candidates, int $flags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE): string
    {
        return (string) json_encode(json_decode($peer->envelope('ice_candidate', ['negotiation' => 1, 'candidates' => $candidates])), $flags);
    }

    public static function characters(): array
    {
        return ['one byte' => ['x'], 'two bytes' => ['é'], 'three bytes' => ['€'], 'four bytes' => ['😀']];
    }

    #[DataProvider('characters')]
    public function test_a_message_may_have_8192_bytes_and_no_more(string $character): void
    {
        [$ann, $bob] = $this->pair();
        $before = $this->snapshot();
        $this->assertRefused($ann->sendRaw($this->offerOf($ann, 8193, $character)), 'oversized');
        $this->assertSame($before, $this->snapshot());

        $body = $this->offerOf($ann, 8192, $character);
        $ann->sendRaw($body)->assertOk();
        $this->assertStringContainsString($body, (string) $bob->connect('poll')->getContent());
    }

    #[DataProvider('characters')]
    public function test_a_candidate_may_have_512_bytes_and_no_more(string $character): void
    {
        [$ann] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $before = $this->snapshot();
        $this->assertRefused($ann->sendRaw($this->candidates($ann, [self::candidateOf(513, $character)])), 'oversized');
        $this->assertRefused($ann->sendRaw($this->candidates($ann, [self::candidateOf(100), self::candidateOf(513, $character)])), 'oversized');
        $this->assertSame($before, $this->snapshot());
        $ann->sendRaw($this->candidates($ann, [self::candidateOf(512, $character)]))->assertOk();
    }

    /** The size is that of the compact form, however the client happened to write it. */
    public function test_a_candidate_is_measured_in_its_compact_form(): void
    {
        [$ann] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();

        foreach (['/', 'é', '😀', "\u{2028}"] as $character) {
            foreach ([JSON_PRETTY_PRINT, 0] as $flags) {
                $escaped = $this->candidates($ann, [self::candidateOf(512, $character)], $flags);
                $this->assertGreaterThan(512, strlen($escaped));
                $ann->sendRaw($escaped)->assertOk();
                $this->assertRefused($ann->sendRaw($this->candidates($ann, [self::candidateOf(513, $character)], $flags)), 'oversized');
            }
        }
    }

    public function test_a_batch_may_have_20_candidates_and_no_more(): void
    {
        [$ann] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $before = $this->snapshot();
        $this->assertRefused($ann->sendRaw($this->candidates($ann, array_fill(0, 21, ['candidate' => 'x']))), 'oversized');
        $this->assertSame($before, $this->snapshot());
        $ann->sendRaw($this->candidates($ann, array_fill(0, 20, ['candidate' => 'x'])))->assertOk();
    }

    public function test_the_whole_message_limit_applies_to_a_valid_batch(): void
    {
        [$ann] = $this->pair();
        $ann->send('sdp_offer', ['negotiation' => 1, 'sdp' => 'x'])->assertOk();
        $before = $this->snapshot();
        $this->assertRefused($ann->sendRaw($this->candidates($ann, array_fill(0, 20, self::candidateOf(512)))), 'oversized');
        $this->assertSame($before, $this->snapshot());
        $ann->sendRaw($this->candidates($ann, array_fill(0, 15, self::candidateOf(512))))->assertOk();
    }
}
