<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;
use App\Models\Signaling\Share;
use App\Signaling\Enums\EndReason;
use App\Signaling\Enums\MessageKind;
use App\Signaling\Enums\RequestStatus;
use App\Signaling\Enums\Role;
use App\Signaling\Enums\ShareStatus;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Str;

/** Creates shares, records join requests, and approves or rejects them. */
class ShareLifecycle
{
    public function __construct(
        private readonly Clock $clock,
        private readonly JoinCode $codes,
        private readonly Journal $journal,
        private readonly Presence $presence,
        private readonly SetupAttempt $attempt,
        private readonly SessionAdmission $admission,
        private readonly EventLogger $events,
    ) {}

    /** Opens the share and returns its join code, which is not stored. */
    public function create(ShareContext $context): string
    {
        $id = $context->principal->shareId;
        // The principal row is locked by ShareTransaction, serialising creations across shares.
        $active = Share::query()->where('owner_id', $context->identity->id)
            ->where('status', ShareStatus::Open->value)->where('expires_at', '>', Clock::sql($context->now))->count();
        $hour = Share::query()->where('owner_id', $context->identity->id)
            ->where('created_at', '>', Clock::sql($context->now->subHour()))->count();
        if ($active >= Protocol::limit('active_shares_per_principal') || $hour >= Protocol::limit('creations_per_hour')) {
            throw Refusal::limit('shares');
        }
        $code = $this->codes->generate();

        try {
            $context->share = Share::query()->create([
                'id' => $id,
                'owner_id' => $context->identity->id,
                'created_at' => $context->now,
                'tailnet' => $context->principal->tailnet,
                'code_hash' => $this->codes->protect($id, $code),
                'status' => ShareStatus::Open,
                'expires_at' => $context->now->addMilliseconds(Protocol::ms('share_lifetime')),
                'next_position' => 1,
                'negotiation' => 1,
                'negotiation_position' => 1,
            ]);
        } catch (UniqueConstraintViolationException) {
            // Someone else created the same identifier at the same moment.
            throw Refusal::accessDenied();
        }

        $context->participants->push(Participant::query()->create([
            'share_id' => $id,
            'principal_id' => $context->identity->id,
            'role' => Role::Sender,
            'email' => $context->principal->email,
        ]));

        $this->events->record('share_created', null, null, $id, $context->now);

        return $code;
    }

    /**
     * Replaces the join code after a lost response, if no one has asked to join.
     *
     * @return array{code?: string}
     */
    public function recreate(ShareContext $context): array
    {
        if ($context->participants->contains(fn (Participant $participant) => $participant->role === Role::Receiver)) {
            return [];
        }
        $code = $this->codes->generate();
        $context->share->update(['code_hash' => $this->codes->protect($context->share->id, $code)]);

        return ['code' => $code];
    }

    /** Whether a new join with this code may be recorded. */
    public function admits(ShareContext $context, string $code): bool
    {
        $offered = $this->codes->protect($context->principal->shareId, $code);

        return $context->isOpen()
            && $context->share->owner_id !== $context->identity->id
            && $context->share->locked_at === null
            && hash_equals($context->share->code_hash, $offered);
    }

    /** Records a join request, tells the sender if they are present, and returns the new session. */
    public function join(ShareContext $context): Session
    {
        $receiver = $context->member();
        if ($receiver === null) {
            $receiver = Participant::query()->create([
                'share_id' => $context->share->id,
                'principal_id' => $context->identity->id,
                'role' => Role::Receiver,
                'email' => $context->principal->email,
                'candidates_used' => 0,
            ]);
            $context->participants->push($receiver);
        }

        $session = $context->session($receiver) ?? $this->admission->start($context, $receiver);
        $this->presence->touch($session, $context->now);
        $receiver->update(['request_status' => RequestStatus::Pending, 'request_id' => (string) Str::uuid()]);

        if ($sender = $context->session($context->sender())) {
            $this->tell($context, $sender, 'share_request', $receiver->request_id);
        }

        return $session;
    }

    public function approve(ShareContext $context, Envelope $envelope): void
    {
        if ($context->share->sas_failures >= Protocol::limit('sas_failures')) {
            throw Refusal::conflict('not_ready');
        }
        if ($context->share->approved_participant_id !== null) {
            throw Refusal::conflict('already_approved');
        }
        $receiver = $this->pending($context, $envelope);

        $this->events->record('share_approved', null, null, $context->share->id, $context->now);
        $receiver->update(['request_status' => RequestStatus::Approved]);
        $context->share->approved_participant_id = $receiver->id;
        $this->attempt->begin($context);
        $this->journal->append($context, $context->session($receiver), MessageKind::Message, $envelope->raw);

        foreach ($context->participants->where('request_status', RequestStatus::Pending) as $other) {
            $other->update(['request_status' => RequestStatus::Superseded]);
            if ($session = $context->session($other)) {
                $this->tell($context, $session, 'share_rejected', $other->request_id);
                $this->presence->end($context, $session, EndReason::Superseded);
            }
        }
    }

    public function reject(ShareContext $context, Envelope $envelope): void
    {
        $receiver = $this->pending($context, $envelope);
        $session = $context->session($receiver);

        $this->events->record('share_rejected', null, null, $context->share->id, $context->now);
        $receiver->update(['request_status' => RequestStatus::Rejected]);
        $this->journal->append($context, $session, MessageKind::Message, $envelope->raw);
        $this->presence->end($context, $session, EndReason::Rejected);
    }

    private function pending(ShareContext $context, Envelope $envelope): Participant
    {
        $receiver = $context->participants->firstWhere('request_id', Identifier::uuid($envelope->payload->request_id));

        if ($receiver?->request_status !== RequestStatus::Pending || $context->session($receiver) === null) {
            throw Refusal::conflict('not_pending');
        }

        return $receiver;
    }

    private function tell(ShareContext $context, Session $recipient, string $type, string $requestId): void
    {
        $this->journal->append($context, $recipient, MessageKind::Message, Envelope::fromService($type, $context->share->id, ['request_id' => $requestId], $this->clock));
    }
}
