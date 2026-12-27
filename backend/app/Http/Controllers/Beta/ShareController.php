<?php

namespace App\Http\Controllers\Beta;

use App\Identity\Identity;
use App\Identity\IdentitySession;
use App\Models\Signaling\Participant;
use App\Models\Signaling\Share;
use App\Models\Signaling\SignalPrincipal;
use App\Signaling\Access;
use App\Signaling\Clock;
use App\Signaling\Enums\EndReason;
use App\Signaling\Enums\RequestStatus;
use App\Signaling\Enums\Role;
use App\Signaling\Enums\ShareStatus;
use App\Signaling\EventLogger;
use App\Signaling\Identifier;
use App\Signaling\InvitationLimiter;
use App\Signaling\JoinGuard;
use App\Signaling\Presence;
use App\Signaling\Principal;
use App\Signaling\ProtectedHash;
use App\Signaling\Protocol;
use App\Signaling\Refusal;
use App\Signaling\SessionPrincipalVerifier;
use App\Signaling\ShareContext;
use App\Signaling\ShareLifecycle;
use App\Signaling\ShareTransaction;
use App\Signaling\TransferGate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Browser session operations. No file content or SAS values pass through these endpoints. */
final class ShareController
{
    public function __construct(
        private readonly SessionPrincipalVerifier $grants,
        private readonly ShareTransaction $transaction,
        private readonly ProtectedHash $hash,
        private readonly Access $access,
        private readonly ShareLifecycle $lifecycle,
        private readonly JoinGuard $joinGuard,
        private readonly InvitationLimiter $invitationLimiter,
        private readonly Presence $presence,
        private readonly TransferGate $gate,
        private readonly EventLogger $events,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $identity = $this->identity($request);
        $principal = SignalPrincipal::query()->where('identity_hash', $this->hash->identity($identity->issuer, $identity->subject))->value('id');
        if ($principal === null) {
            return $this->json(['shares' => []]);
        }
        $rows = Share::query()
            ->join('signal_participants as p', 'p.share_id', '=', 'signal_shares.id')
            ->where('p.principal_id', $principal)
            ->where('signal_shares.expires_at', '>', Clock::sql(now('UTC')))
            ->whereIn('signal_shares.status', ['open', 'closed'])
            ->where(function ($query) {
                $query->where(function ($sender) {
                    $sender->where('p.role', 'sender')->whereColumn('signal_shares.owner_id', 'p.principal_id');
                })->orWhere(function ($receiver) {
                    $receiver->where('p.role', 'receiver')->whereColumn('signal_shares.approved_participant_id', 'p.id');
                });
            })
            ->orderByDesc('signal_shares.status')->orderByDesc('signal_shares.expires_at')->limit(100)
            ->get(['signal_shares.*', 'p.role as participant_role']);

        return $this->json(['shares' => $rows->map(fn (Share $share) => [
            'shareId' => $share->id, 'role' => $share->participant_role, 'status' => $share->status->value,
            'completed' => $share->completed_negotiation !== null,
            'expiresAt' => (int) $share->expires_at->getTimestampMs(), 'locked' => $share->locked_at !== null,
            'tailnet' => $share->tailnet, 'approved' => $share->approved_participant_id !== null,
        ])->values()->all()]);
    }

    public function create(Request $request): JsonResponse
    {
        $this->identity($request);
        $tailnet = $request->input('tailnet', false);
        if (! is_bool($tailnet)) {
            throw Refusal::malformed();
        }

        // The share and its code are created by share_created, under the principal lock.
        return $this->grantResponse((string) Str::uuid(), Role::Sender, $tailnet);
    }

    public function join(Request $request): JsonResponse
    {
        $identity = $this->identity($request);
        $share = $this->shareId($request->input('shareId'));
        $code = $request->input('code');
        if (! is_string($code) || $code === '' || strlen($code) > 64) {
            throw Refusal::malformed();
        }
        $principal = $this->principal($identity, $share, Role::Receiver);
        $address = (string) $request->server->get('REMOTE_ADDR');
        $this->invitationLimiter->admit($identity, $address);
        // Unknown IDs never create principal or per-share throttle rows.
        if (! Share::query()->whereKey($share)->exists()) {
            throw Refusal::accessDenied();
        }
        $this->joinGuard->prepare($share, $address);
        $details = $this->transaction->run($principal, fn () => null, function (ShareContext $context) use ($code, $address) {
            $throttle = $this->joinGuard->admit($context, $address);
            if (! $this->lifecycle->admits($context, $code)) {
                $this->joinGuard->failed($context, $throttle);

                return Refusal::accessDenied();
            }

            // A successful preview does not consume a join attempt. The actual share_join records it.
            return ['tailnet' => $context->share->tailnet, 'senderEmail' => $context->sender()?->email];
        }, contact: false);

        return $this->grantResponse($share, Role::Receiver, extra: $details);
    }

    public function grant(Request $request, string $share): JsonResponse
    {
        $identity = $this->identity($request);
        $share = $this->shareId($share);
        $role = is_string($request->input('role')) ? Role::tryFrom($request->input('role')) : null;
        if ($role === null || $this->participant($identity, $share, $role) === null) {
            throw Refusal::accessDenied();
        }

        return $this->grantResponse($share, $role);
    }

    public function show(Request $request, string $share): JsonResponse
    {
        $identity = $this->identity($request);
        $share = $this->shareId($share);
        $participant = $this->participant($identity, $share, Role::Sender)
            ?? $this->participant($identity, $share, Role::Receiver)
            ?? throw Refusal::accessDenied();
        $principal = $this->principal($identity, $share, $participant->role);
        $details = $this->transaction->run($principal, function (ShareContext $context) {
            if ($context->member() === null) {
                throw Refusal::accessDenied();
            }
        }, function (ShareContext $context) {
            $sender = $context->member()->role === Role::Sender;
            $describe = fn (Participant $p) => ['requestId' => $p->request_id, 'email' => $p->email];
            $pending = $sender
                ? $context->participants->where('request_status', RequestStatus::Pending)->map($describe)->values()->all()
                : [];
            $approved = $sender || $context->approved()?->id === $context->member()->id ? $context->approved() : null;

            return [
                'pending' => $pending, 'approved' => $approved === null ? null : $describe($approved),
                'locked' => $context->share->locked_at !== null, 'status' => $context->share->status->value,
                'completed' => $approved !== null && $context->share->completed_negotiation !== null,
                'tailnet' => $context->share->tailnet, 'senderEmail' => $context->sender()?->email,
            ];
        }, contact: false);

        return $this->json($details);
    }

    public function action(Request $request, string $share): JsonResponse
    {
        $identity = $this->identity($request);
        $share = $this->shareId($share);
        $action = $request->input('action');
        if (! in_array($action, ['close', 'unlock', 'regenerate', 'replace'], true)) {
            throw Refusal::malformed();
        }
        $principal = $this->principal($identity, $share, Role::Sender);
        $tailnet = $this->transaction->run($principal, $this->access->member(...), function (ShareContext $context) use ($action) {
            if ($action === 'replace') {
                $receiver = $context->approved();
                $session = $context->session($receiver);
                if ($receiver === null || $session === null) {
                    throw Refusal::conflict('not_ready');
                }
                $this->presence->depart($context, $session, EndReason::Left);
            } elseif ($action === 'unlock') {
                if ($context->share->locked_at === null
                    || ($context->share->sas_failures < Protocol::limit('sas_failures')
                        && $context->principal->authenticatedAt <= $context->share->locked_at)) {
                    throw Refusal::conflict('not_ready');
                }
                $context->share->update([
                    'locked_at' => null, 'sas_failures' => 0, 'failures_counted_from' => $context->now,
                ]);
                $this->events->record('share_unlocked', null, null, $context->share->id, $context->now);
            } else {
                $this->presence->endShare($context, ShareStatus::Closed);
                $this->events->record('share_closed', null, null, $context->share->id, $context->now);
            }

            return $context->share->tailnet;
        }, contact: false);

        return $action === 'regenerate'
            ? $this->grantResponse((string) Str::uuid(), Role::Sender, $tailnet)
            : $this->json(['ok' => true]);
    }

    public function gate(Request $request, string $share): JsonResponse
    {
        $identity = $this->identity($request);
        $share = $this->shareId($share);
        $negotiation = $request->input('negotiation');
        if (! is_int($negotiation) || $negotiation < 1) {
            throw Refusal::malformed();
        }
        $principal = $this->principal($identity, $share, Role::Receiver);
        $this->transaction->run($principal, function (ShareContext $context) {
            $member = $this->access->member($context);
            $this->access->approved($context, $member);
        }, function (ShareContext $context) use ($negotiation) {
            if ($negotiation !== $context->share->negotiation || $context->ownSession() === null || ! $this->gate->open($context->share)) {
                throw Refusal::conflict('not_ready');
            }
            $this->events->record('transfer_gate_opened', null, null, $context->share->id, $context->now);
        }, contact: false);

        return $this->json(['ready' => true]);
    }

    private function identity(Request $request): Identity
    {
        return IdentitySession::current($request) ?? throw Refusal::unauthenticated();
    }

    private function shareId(mixed $value): string
    {
        return Identifier::uuid($value) ?? throw Refusal::malformed();
    }

    private function principal(Identity $identity, string $share, Role $role): Principal
    {
        return new Principal($identity->issuer, $identity->subject, $identity->expiresAt,
            $identity->authenticatedAt, $share, $role, $identity->email);
    }

    private function participant(Identity $identity, string $share, Role $role): ?Participant
    {
        $id = SignalPrincipal::query()->where('identity_hash', $this->hash->identity($identity->issuer, $identity->subject))->value('id');
        if ($id === null) {
            return null;
        }

        return Participant::query()->where('share_id', $share)->where('principal_id', $id)->where('role', $role->value)->first();
    }

    private function grantResponse(string $share, Role $role, bool $tailnet = false, array $extra = []): JsonResponse
    {
        return $this->json(['shareId' => $share, 'authorization' => $this->grants->issue($share, $role, $tailnet)] + $extra);
    }

    private function json(array $data): JsonResponse
    {
        return response()->json($data, 200, ['Cache-Control' => 'no-store, private']);
    }
}
