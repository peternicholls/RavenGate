<?php

namespace App\Signaling;

use App\Models\Signaling\Claim;
use App\Models\Signaling\Connection;
use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;
use App\Signaling\Enums\ConnectionStatus;
use App\Signaling\Enums\EndReason;
use App\Signaling\Enums\MessageKind;
use App\Signaling\Enums\RequestStatus;
use App\Signaling\Enums\Role;
use App\Signaling\Enums\SessionStatus;
use App\Signaling\Enums\ShareStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Str;

/**
 * Records contact, and ends sessions when someone leaves, times out or gives up. Timeouts are
 * calculated when a request arrives, so no background process is needed.
 */
class Presence
{
    public function __construct(private readonly Journal $journal, private readonly SetupAttempt $attempt, private readonly EventLogger $events, private readonly Clock $clock) {}

    public function touch(Session $session, CarbonImmutable $now): void
    {
        $until = self::keptUntil($now);

        $session->update([
            'last_contact_at' => $now,
            // Someone who has stepped back has longer, and ordinary contact must not shorten that.
            'present_until' => $session->present_until->max($until),
        ]);
    }

    public function hasOverdue(ShareContext $context): bool
    {
        return $context->isOpen()
            && ($context->now >= $context->share->expires_at
                || ($context->share->sas_deadline !== null && $context->now >= $context->share->sas_deadline)
                || $context->sessions->contains(fn (Session $session) => $this->isOverdue($session, $context->now)));
    }

    public function applyOverdue(ShareContext $context): void
    {
        if (! $context->isOpen()) {
            return;
        }
        if ($context->now >= $context->share->expires_at) {
            $this->endShare($context, ShareStatus::Expired);

            return;
        }

        if ($context->share->sas_deadline !== null && $context->now >= $context->share->sas_deadline) {
            $this->failCheckpoint($context, false);
        }

        $overdue = $context->sessions->filter(fn (Session $session) => $this->isOverdue($session, $context->now))->sortBy('present_until');
        foreach ($overdue as $session) {
            // An earlier departure may already have ended this one.
            if ($session->status === SessionStatus::Active) {
                $this->depart($context, $session, EndReason::TimedOut);
                $this->events->record('participant_timed_out', null, null, $context->share->id, $context->now);
            }
        }
    }

    /**
     * Ends the current comparison, invalidates approval and leaves the receiver pending
     * for a fresh decision. The share row is locked by the caller.
     */
    public function failCheckpoint(ShareContext $context, bool $mismatch): void
    {
        $share = $context->share;
        $receiver = $context->approved();
        if ($receiver === null || $share->failed_negotiation === $share->negotiation) {
            return;
        }
        $old = $share->negotiation;
        $count = $share->sas_failures + ($mismatch ? 1 : 0);
        $locked = $count >= Protocol::limit('sas_failures');
        $share->update([
            'sas_failures' => $count,
            'failed_negotiation' => $old,
            'failed_participant_id' => $receiver->id,
            'approved_participant_id' => null,
            'sas_deadline' => null,
            'locked_at' => $locked ? $context->now : $share->locked_at,
        ]);
        $receiver->update(['request_status' => RequestStatus::Pending, 'request_id' => (string) Str::uuid()]);
        $this->attempt->advance($context);
        foreach ([$context->sender(), $receiver] as $participant) {
            if ($session = $context->session($participant)) {
                $this->journal->control($context, $session, [
                    'type' => 'trust_failed',
                    'negotiation' => $share->negotiation,
                    'reason' => $mismatch ? 'mismatch' : 'timeout',
                    'locked' => $locked,
                    'request_id' => $receiver->request_id,
                ]);
            }
        }
        if ($sender = $context->session($context->sender())) {
            $this->journal->append($context, $sender, MessageKind::Message,
                Envelope::fromService('share_request', $share->id, ['request_id' => $receiver->request_id], $this->clock));
        }
        $this->events->record($mismatch ? 'sas_mismatch' : 'sas_timeout', null, null, $share->id, $context->now);
    }

    private function isOverdue(Session $session, CarbonImmutable $now): bool
    {
        return $session->present_until < $now;
    }

    /** How long ordinary contact keeps a place. */
    public static function keptUntil(CarbonImmutable $now): CarbonImmutable
    {
        return $now->addMilliseconds(Protocol::ms('reconnection'));
    }

    /**
     * Ends the session of someone who has gone and tells the others, as "Who is told when someone
     * goes" in contracts/messages.md defines.
     *
     * @param  EndReason  $reason  Left, TimedOut or Failed
     */
    public function depart(ShareContext $context, Session $session, EndReason $reason): void
    {
        $participant = $context->participants->firstWhere('id', $session->participant_id);
        $this->end($context, $session, $reason);

        $participant->role === Role::Sender
            ? $this->senderGone($context, $reason)
            : $this->receiverGone($context, $participant, $reason);
    }

    private function receiverGone(ShareContext $context, Participant $receiver, EndReason $reason): void
    {
        $receiver->update(['request_status' => $reason === EndReason::TimedOut ? RequestStatus::TimedOut : RequestStatus::Left]);

        if ($context->share->approved_participant_id === $receiver->id) {
            $context->share->approved_participant_id = null;
            $this->attempt->advance($context);
        }
        if ($sender = $context->session($context->sender())) {
            $this->journal->control($context, $sender, [
                'type' => 'peer_left',
                'reason' => $reason->value,
                'request_id' => $receiver->request_id,
                'negotiation' => $context->share->negotiation,
            ]);
        }
    }

    private function senderGone(ShareContext $context, EndReason $reason): void
    {
        if ($approved = $context->approved()) {
            $approved->update(['request_status' => RequestStatus::SenderGone]);
            if ($session = $context->session($approved)) {
                $this->end($context, $session, match ($reason) {
                    EndReason::TimedOut => EndReason::SenderTimedOut,
                    EndReason::Failed => EndReason::SenderFailed,
                    default => EndReason::SenderLeft,
                });
            }
            $context->share->approved_participant_id = null;
            $this->attempt->advance($context);
        }

        foreach ($context->participants->where('request_status', RequestStatus::Pending) as $pending) {
            if ($session = $context->session($pending)) {
                $this->journal->control($context, $session, [
                    'type' => 'peer_left',
                    'reason' => $reason->value,
                    'negotiation' => $context->share->negotiation,
                ]);
            }
        }
    }

    /** Ends one session. The request it holds notices within 250 ms, delivers the reason and closes. */
    public function end(ShareContext $context, Session $session, EndReason $reason): void
    {
        $session->update(['status' => SessionStatus::Ended, 'end_reason' => $reason]);
        $context->forget($session);

        Claim::query()->where('session_id', $session->id)->delete();
        Connection::query()->where('session_id', $session->id)->where('status', ConnectionStatus::Current->value)->update([
            'status' => ConnectionStatus::Closing->value,
            'expires_at' => Clock::sql($context->now->addMilliseconds(Protocol::ms('connection_grace'))),
        ]);
    }

    public function endShare(ShareContext $context, ShareStatus $status): void
    {
        foreach ($context->sessions as $session) {
            $this->end($context, $session, EndReason::from($status->value));
        }
        $context->share->update([
            'status' => $status, 'approved_participant_id' => null, 'active_transfer_negotiation' => null,
            'sas_deadline' => null, 'code_hash' => bin2hex(random_bytes(32)),
        ]);
    }
}
