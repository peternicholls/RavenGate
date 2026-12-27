<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;
use App\Signaling\Enums\DirectState;
use App\Signaling\Enums\EndReason;
use App\Signaling\Enums\MessageKind;
use App\Signaling\Enums\Role;
use Illuminate\Support\Facades\DB;

/** Checks and stores one message. Everything it changes is saved in one transaction. */
class MessageHandler
{
    public function __construct(
        private readonly ShareTransaction $transaction,
        private readonly Access $access,
        private readonly DuplicateGuard $duplicates,
        private readonly ShareLifecycle $lifecycle,
        private readonly Journal $journal,
        private readonly TransferGate $gate,
        private readonly Presence $presence,
        private readonly DirectConnection $direct,
        private readonly EventLogger $events,
        private readonly Quotas $quotas,
        private readonly JoinGuard $guard,
        private readonly Clock $clock,
    ) {}

    /** @return array{duplicate: bool, result: array} */
    public function handle(Principal $principal, Envelope $envelope, ?int $applied, ?string $negotiation, ?string $direct, string $address): array
    {
        if ($envelope->shareId !== $principal->shareId
            || ! in_array($principal->role->value, Protocol::message($envelope->type)['from'], true)) {
            throw Refusal::accessDenied();
        }

        $direct = $this->reportedState($envelope, $direct);

        return match ($envelope->type) {
            'share_created' => $this->create($principal, $envelope),
            'share_join' => $this->join($principal, $envelope, $address),
            default => $this->exchange($principal, $envelope, $applied, $this->reportedAttempt($envelope, $negotiation, $direct), $direct),
        };
    }

    /** Only a ping can report a direct connection. */
    private function reportedState(Envelope $envelope, ?string $header): ?DirectState
    {
        if ($header === null) {
            return null;
        }

        return ($envelope->type === 'ping' ? DirectState::tryFrom($header) : null) ?? throw Refusal::malformed();
    }

    private function reportedAttempt(Envelope $envelope, ?string $header, ?DirectState $direct): ?int
    {
        if ($envelope->type !== 'transfer_complete' && $direct === null) {
            return null;
        }

        return preg_match('/^[1-9]\d{0,8}$/D', (string) $header) === 1 ? (int) $header : throw Refusal::malformed();
    }

    private function create(Principal $principal, Envelope $envelope): array
    {
        return $this->transaction->run($principal, function (ShareContext $context) {
            if ($context->share !== null) {
                $this->access->member($context);
            }
        }, function (ShareContext $context) use ($envelope) {
            if ($context->share !== null) {
                return $this->answer($this->lifecycle->recreate($context), duplicate: true);
            }
            $code = $this->lifecycle->create($context);
            // The code itself is never stored, so it is left out of the saved result.
            $this->duplicates->remember($context, $context->member(), $envelope->msgId, null, []);

            return $this->answer(['code' => $code]);
        });
    }

    private function join(Principal $principal, Envelope $envelope, string $address): array
    {
        $this->guard->prepare($principal->shareId, $address);

        return $this->transaction->run($principal, function (ShareContext $context) {
            if ($context->member() !== null) {
                $this->access->member($context);
            }
        }, function (ShareContext $context) use ($envelope, $address) {
            $member = $context->member();
            if (($known = $this->duplicates->find($member, $envelope->msgId)) !== null) {
                return $this->answer($known, duplicate: true);
            }
            if ($member !== null && $context->share->approved_participant_id === $member->id) {
                throw Refusal::conflict('already_approved');
            }
            $throttle = $this->guard->admit($context, $address);
            if (! $this->lifecycle->admits($context, $envelope->payload->code)) {
                // Returned, not thrown, so that the failure is saved.
                $this->guard->failed($context, $throttle);

                return Refusal::accessDenied();
            }

            try {
                // Undone by itself if a limit refuses it, so that the attempt is still counted.
                $result = DB::transaction(function () use ($context, $envelope) {
                    if ($session = $context->ownSession()) {
                        $this->quotas->admitMessage($context, $session);
                    }
                    $session = $this->lifecycle->join($context);
                    $result = ['request_id' => $context->member()->request_id];
                    $this->duplicates->remember($context, $context->member(), $envelope->msgId, $session, $result);

                    return $result;
                });
            } catch (Refusal $refusal) {
                $this->guard->interrupted($context, $throttle);

                return $refusal;
            }
            $this->guard->succeeded($context, $throttle);

            return $this->answer($result);
        }, contact: false);
    }

    private function exchange(Principal $principal, Envelope $envelope, ?int $applied, ?int $reported, ?DirectState $direct): array
    {
        $betweenPeers = $reported !== null || Protocol::message($envelope->type)['negotiated'];

        return $this->transaction->run($principal, function (ShareContext $context) use ($applied, $betweenPeers, $envelope) {
            $member = $this->access->member($context, $envelope->type === 'transfer_complete');
            $this->journal->checkPosition($context, $context->ownSession(), $applied);
            if ($betweenPeers && ! $this->repeatedMismatch($context, $member, $envelope)) {
                $this->access->approved($context, $member);
            }
        }, function (ShareContext $context) use ($envelope, $applied, $reported, $direct) {
            $member = $context->member();
            if ($this->repeatedMismatch($context, $member, $envelope)) {
                return $this->answer([], duplicate: true);
            }
            if (($known = $this->duplicates->find($member, $envelope->msgId)) !== null) {
                return $this->answer($known, duplicate: true);
            }
            // A completed report is idempotent even after both sessions have ended.
            if ($envelope->type === 'transfer_complete' && $context->share->completed_negotiation === $reported) {
                return $this->answer([], duplicate: true);
            }
            $session = $context->ownSession() ?? throw Refusal::conflict('no_session');
            $this->journal->acknowledge($context, $session, $applied);

            $result = [];
            switch ($envelope->type) {
                case 'ping':
                    $result = ['pong' => Envelope::serviceFields('pong', $context->share->id, [], $this->clock)];
                    if ($direct !== null) {
                        $result += $this->direct->report($context, $member, $session, $direct, $reported);
                    }
                    break;
                case 'share_approved':
                    $this->lifecycle->approve($context, $envelope);
                    break;
                case 'share_rejected':
                    $this->lifecycle->reject($context, $envelope);
                    break;
                case 'transfer_complete':
                    if (! $this->gate->complete($context->share, $reported)) {
                        return $this->answer([], duplicate: true);
                    }
                    $this->relay($context, $member, $envelope);
                    // End both sessions after journalling the final report. This also releases held places.
                    foreach ($context->sessions as $peerSession) {
                        $this->presence->end($context, $peerSession, EndReason::Closed);
                    }
                    $this->events->record('transfer_completed', null, null, $context->share->id, $context->now);
                    break;
                case 'sas_confirm':
                    $this->advanceSetup($context, $member, $session, $envelope);
                    if (! $envelope->payload->confirmed) {
                        $this->presence->failCheckpoint($context, true);
                        $result = ['trustFailed' => true, 'locked' => $context->share->locked_at !== null];
                    } else {
                        $this->relay($context, $member, $envelope, $context->share->negotiation);
                    }
                    break;
                default:
                    $this->advanceSetup($context, $member, $session, $envelope);
                    $this->relay($context, $member, $envelope, $context->share->negotiation);
            }
            // Checked after the state, as documented. A refusal undoes everything above.
            $this->quotas->admit($context, $member, $session, $envelope);
            $this->duplicates->remember($context, $member, $envelope->msgId, $session, $result);

            return $this->answer($result);
        });
    }

    /** A second report of the same failed comparison cannot count again. */
    private function repeatedMismatch(ShareContext $context, Participant $member, Envelope $envelope): bool
    {
        return $envelope->type === 'sas_confirm' && ! $envelope->payload->confirmed
            && $context->share->failed_negotiation === $envelope->payload->negotiation
            && ($member->role === Role::Sender || $member->id === $context->share->failed_participant_id);
    }

    /** Checks that a connection or comparison message fits the current attempt, and records it. */
    private function advanceSetup(ShareContext $context, Participant $member, Session $session, Envelope $envelope): void
    {
        $share = $context->share;
        $attempt = $envelope->payload->negotiation;

        if ($attempt < $share->negotiation) {
            throw Refusal::conflict('old_negotiation');
        }
        $ready = $attempt === $share->negotiation && $context->isApprovedPeer($member) && match ($envelope->type) {
            'sdp_offer' => true,
            'sdp_answer', 'ice_candidate' => $share->offer_accepted,
            'sas_confirm' => $share->answer_accepted,
        };
        if (! $ready) {
            throw Refusal::conflict('not_ready');
        }

        $progress = match ($envelope->type) {
            'sdp_offer' => 'offer_accepted',
            'sdp_answer' => 'answer_accepted',
            'sas_confirm' => $member->role === Role::Sender ? 'sender_confirmed' : 'receiver_confirmed',
            default => null,
        };
        if (in_array($envelope->type, ['sdp_offer', 'sdp_answer'], true) && $share->{$progress}) {
            throw Refusal::conflict('already_sent');
        }
        if ($progress !== null && ($envelope->type !== 'sas_confirm' || $envelope->payload->confirmed)) {
            $share->update([$progress => true]);
        }
        if ($envelope->type === 'sdp_answer') {
            $share->update(['sas_deadline' => $context->now->addMilliseconds(Protocol::ms('sas_wait'))]);
        }
        if ($share->sender_confirmed && $share->receiver_confirmed) {
            $share->update(['sas_deadline' => null]);
        }
        $session->update(['negotiation_used' => $share->negotiation]);
    }

    private function relay(ShareContext $context, Participant $from, Envelope $envelope, ?int $negotiation = null): void
    {
        $recipient = $context->session($context->peerOf($from)) ?? throw Refusal::conflict('not_ready');
        $this->journal->append($context, $recipient, MessageKind::Message, $envelope->raw, $negotiation);
    }

    private function answer(array $result, bool $duplicate = false): array
    {
        return ['duplicate' => $duplicate, 'result' => $result];
    }
}
