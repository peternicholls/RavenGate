<?php

namespace App\Signaling;

use App\Models\Signaling\Message;
use App\Models\Signaling\Session;
use App\Signaling\Enums\MessageKind;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

/** The stored queue of items. The share must be locked while anything is added or acknowledged. */
class Journal
{
    /** Stores one item for one session and gives it the share's next position. */
    public function append(ShareContext $context, Session $recipient, MessageKind $kind, string $body, ?int $negotiation = null): int
    {
        $share = $context->share;
        $position = $share->next_position;

        Message::query()->insert([
            'share_id' => $share->id,
            'position' => $position,
            'previous_position' => $recipient->last_position,
            'negotiation' => $negotiation,
            'recipient_session_id' => $recipient->id,
            'kind' => $kind->value,
            'body' => $body,
            'accepted_at' => Clock::sql($context->now),
        ]);
        $share->update(['next_position' => $position + 1]);
        $recipient->update(['last_position' => $position]);

        return $position;
    }

    public function control(ShareContext $context, Session $recipient, array $body): int
    {
        return $this->append($context, $recipient, MessageKind::Control, Item::encode($body));
    }

    /**
     * Items after a position that may still be delivered, in order.
     *
     * @return list<Item>
     */
    public function after(Session $session, int $position, CarbonImmutable $now): array
    {
        return $this->query($session, $position)
            ->where('accepted_at', '>', Clock::sql(self::deliveryLimit($now)))
            ->orderBy('position')->limit(Protocol::limit('poll_items'))->get()
            ->map(Item::stored(...))->all();
    }

    /** Whether anything after a position can no longer be delivered, removed or not. */
    public function isMissingAfter(Session $session, int $position, CarbonImmutable $now): bool
    {
        return $session->trimmed_position > $position
            || $this->query($session, $position)->where('accepted_at', '<=', Clock::sql(self::deliveryLimit($now)))->exists();
    }

    /** Items accepted at or before this time are never delivered. */
    public static function deliveryLimit(CarbonImmutable $now): CarbonImmutable
    {
        return $now->subMilliseconds(Protocol::ms('message_retention'));
    }

    /** Saved before items are sent, so that the client can acknowledge anything it receives. */
    public function markSent(Session $session, int $position): void
    {
        if ($position > ($session->sent_position ?? -1)) {
            $session->update(['sent_position' => $position]);
        }
    }

    /** Reads a position from a header. */
    public static function position(?string $header): ?int
    {
        if ($header === null) {
            return null;
        }

        return preg_match('/^\d{1,18}$/D', $header) === 1 ? (int) $header : throw Refusal::malformed();
    }

    /**
     * Refuses a position later than anything sent to this participant.
     */
    public function checkPosition(ShareContext $context, ?Session $session, ?int $position): void
    {
        if ($position === null || $this->isFromEarlierSession($session, $position)) {
            if ($position !== null && $position >= $context->share->next_position) {
                throw Refusal::malformed();
            }

            return;
        }
        if ($position > ($session->sent_position ?? -1)) {
            throw Refusal::malformed();
        }
    }

    public function isFromEarlierSession(?Session $session, int $position): bool
    {
        return $session === null
            || $position < $session->start_position
            || ($position === $session->start_position && $session->sent_position === null);
    }

    /** Records a checked position. It covers every earlier item for this session too. */
    public function acknowledge(ShareContext $context, Session $session, ?int $position): void
    {
        if ($position === null || $this->isFromEarlierSession($session, $position)) {
            return;
        }
        if ($position > ($session->applied_position ?? -1)) {
            $session->applied_position = $position;
        }

        $attempt = $context->share->negotiation;
        if ($session->negotiation_used !== $attempt
            && Message::query()->where('recipient_session_id', $session->id)->where('position', '<=', $position)->where('negotiation', $attempt)->exists()) {
            $session->negotiation_used = $attempt;
        }
        $session->save();
    }

    private function query(Session $session, int $position): Builder
    {
        return Message::query()->where('recipient_session_id', $session->id)->where('position', '>', $position);
    }
}
