<?php

namespace App\Http\Controllers\Signaling;

use App\Signaling\Envelope;
use App\Signaling\Journal;
use App\Signaling\MessageHandler;
use App\Signaling\Principal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MessageController
{
    public function __invoke(Request $request, MessageHandler $handler): JsonResponse
    {
        // Laravel trims parsed input, which would change connection details, so read the body itself.
        $envelope = Envelope::parse($request->getContent());

        $answer = $handler->handle(
            $request->attributes->get(Principal::class),
            $envelope,
            Journal::position($request->headers->get('Raven-Applied')),
            $request->headers->get('Raven-Negotiation'),
            $request->headers->get('Raven-Direct'),
            (string) $request->server->get('REMOTE_ADDR'),
        );

        return new JsonResponse([
            'accepted' => true,
            'msg_id' => $envelope->msgId,
            'duplicate' => $answer['duplicate'],
            'result' => (object) $answer['result'],
        ], 200, ['Cache-Control' => 'no-store']);
    }
}
