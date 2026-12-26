<?php

namespace App\Signaling;

use App\Models\Signaling\Participant;
use App\Models\Signaling\Session;
use App\Models\Signaling\Share;
use App\Models\Signaling\SignalPrincipal;
use App\Signaling\Enums\Role;
use App\Signaling\Enums\ShareStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * The locked rows for one share within one transaction. Every class works on these same objects,
 * so a change made by one is seen by the next.
 */
class ShareContext
{
    /**
     * The principal and identity are null when a scheduled command applies a timeout.
     *
     * @param  Collection<int, Participant>  $participants
     * @param  Collection<int, Session>  $sessions  active sessions only
     */
    public function __construct(
        public readonly ?Principal $principal,
        public readonly ?SignalPrincipal $identity,
        public ?Share $share,
        public Collection $participants,
        public Collection $sessions,
        public readonly CarbonImmutable $now,
    ) {}

    /** The requesting principal's own role in the share. */
    public function member(): ?Participant
    {
        return $this->participants->first(fn (Participant $participant) => $participant->principal_id === $this->identity->id
            && $participant->role === $this->principal->role);
    }

    public function session(?Participant $participant): ?Session
    {
        return $participant === null
            ? null
            : $this->sessions->first(fn (Session $session) => $session->participant_id === $participant->id);
    }

    public function ownSession(): ?Session
    {
        return $this->session($this->member());
    }

    public function sender(): ?Participant
    {
        return $this->participants->first(fn (Participant $participant) => $participant->role === Role::Sender);
    }

    public function approved(): ?Participant
    {
        return $this->participants->first(fn (Participant $participant) => $participant->id === $this->share?->approved_participant_id);
    }

    /** The other half of the approved pair, or null if this participant is not in it. */
    public function peerOf(Participant $participant): ?Participant
    {
        return match (true) {
            $participant->role === Role::Sender => $this->approved(),
            $participant->id === $this->share->approved_participant_id => $this->sender(),
            default => null,
        };
    }

    public function isApprovedPeer(Participant $participant): bool
    {
        return $this->peerOf($participant) !== null;
    }

    public function isOpen(): bool
    {
        return $this->share?->status === ShareStatus::Open;
    }

    public function forget(Session $session): void
    {
        $this->sessions = $this->sessions->reject(fn (Session $other) => $other->id === $session->id)->values();
    }
}
