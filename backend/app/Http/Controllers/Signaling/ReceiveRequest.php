<?php

namespace App\Http\Controllers\Signaling;

use App\Signaling\Journal;
use App\Signaling\Principal;
use App\Signaling\Refusal;
use Illuminate\Http\Request;

/** The headers shared by stream and poll requests. */
final readonly class ReceiveRequest
{
    private function __construct(public Principal $principal, public ?int $position, public bool $resync, public ?string $claim) {}

    public static function from(Request $request): self
    {
        $resync = $request->headers->get('Raven-Resync');
        $claim = $request->headers->get('Raven-Claim');

        if (($resync !== null && $resync !== '1') || ($claim !== null && preg_match('/^[0-9a-f]{32}$/D', $claim) !== 1)) {
            throw Refusal::malformed();
        }

        return new self(
            $request->attributes->get(Principal::class),
            Journal::position($request->headers->get('Last-Event-ID')),
            $resync === '1',
            $claim,
        );
    }
}
