<?php

namespace App\Http\Controllers\Signaling;

use App\Signaling\Access;
use App\Signaling\Enums\EndReason;
use App\Signaling\Journal;
use App\Signaling\Presence;
use App\Signaling\Principal;
use App\Signaling\Refusal;
use App\Signaling\ShareContext;
use App\Signaling\ShareTransaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LeaveController
{
    public function __invoke(Request $request, ShareTransaction $transaction, Access $access, Presence $presence, Journal $journal): JsonResponse
    {
        $reason = match ($request->headers->get('Raven-Leave-Reason', 'user')) {
            'user' => EndReason::Left,
            'recovery_failed' => EndReason::Failed,
            default => throw Refusal::malformed(),
        };
        $applied = Journal::position($request->headers->get('Raven-Applied'));

        $transaction->run($request->attributes->get(Principal::class), function (ShareContext $context) use ($access, $journal, $applied) {
            $access->member($context);
            $journal->checkPosition($context, $context->ownSession(), $applied);
        }, function (ShareContext $context) use ($presence, $reason) {
            // Leaving again has no further effect.
            if ($session = $context->ownSession()) {
                $presence->depart($context, $session, $reason);
            }
        });

        return new JsonResponse(['left' => true], 200, ['Cache-Control' => 'no-store']);
    }
}
