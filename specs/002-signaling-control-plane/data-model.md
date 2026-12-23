# Data Model: Signaling Control Plane

All times are UTC with microseconds. "Protected" means a keyed hash made with a secret that is not stored in the database. No table holds file content, raw network addresses or raw join codes.

## Tables

### `signal_principals`

One row per verified identity. Locked first when counting sessions.

| Field | Rule |
|---|---|
| `id` | Primary key |
| `identity_hash` | Protected issuer and subject; unique |

### `signal_shares`

| Field | Rule |
|---|---|
| `id` | UUIDv4 chosen by the sender's client; primary key |
| `owner_id` | Principal |
| `code_hash` | Protected join code |
| `status` | `open`, `closed` or `expired` |
| `expires_at` | 24 hours after creation |
| `next_position` | Next delivery position; starts at 1 |
| `negotiation` | Current setup attempt; starts at 1 |
| `negotiation_position` | Position at which this attempt began |
| `offer_accepted`, `answer_accepted` | Whether each was accepted in this attempt. Each is accepted once, and an answer needs an offer. |
| `active_transfer_negotiation` | Empty, or the attempt with an active transfer. Set only by the transfer gate below. |
| `completed_negotiation` | Empty, or the attempt whose completion report was accepted |
| `sender_confirmed`, `receiver_confirmed` | Set only by `sas_confirm` with `confirmed: true` in this attempt |
| `approved_participant_id` | Empty, or the one approved receiver |
| `locked_at`, `failures_counted_from` | Join lock and the start of the current failure count |

### `signal_participants`

A principal's lasting role in a share. Unique by share, principal and role.

| Field | Rule |
|---|---|
| `id`, `share_id`, `principal_id` | Identity |
| `role` | `sender` or `receiver` |
| `request_status` | Receiver only: `pending`, `approved`, `rejected`, `superseded`, `left`, `timed_out` or `sender_gone` |
| `request_id` | UUIDv4, renewed on every join request |
| `candidates_used` | 0–200; never reset |

### `signal_sessions`

One period of presence. At most one active session per participant.

| Field | Rule |
|---|---|
| `id`, `participant_id`, `principal_id` | Identity |
| `status` | `active` or `ended` |
| `end_reason` | `left`, `timed_out`, `rejected`, `superseded`, `failed`, `sender_left`, `sender_timed_out`, `sender_failed`, `closed` or `expired` |
| `start_position` | Messages at or before this belong to an earlier session |
| `last_position` | Last item stored for this session; starts at `start_position` |
| `sent_position` | Highest position sent to this client, saved before it is sent |
| `applied_position` | Last acknowledged position; never decreases or exceeds `sent_position` |
| `negotiation_used` | Last attempt in which this participant sent or acknowledged a connection or comparison message |
| `trimmed_position` | Highest position removed from this session's messages |
| `last_contact_at` | Updated on requests and at least every 10 seconds by a live stream |
| `present_until` | When this session times out. The rules are under [Stepping back](#stepping-back). |
| `direct_negotiation` | Empty, or the attempt for which this peer has reported a direct connection. Cleared when a new attempt starts. |
| `opening_window_at`, `stream_openings` | Start and count of the current minute's stream openings; at most 10. Retries with a claim are not counted. |
| `last_method` | Empty, `stream` or `poll`: how the session last held a connection. Used only to count moves to polling. A poll by a peer that has stepped back is not counted as a move. |

### `signal_connections`

One row per held request, including one that has been replaced but has not finished closing.

| Field | Rule |
|---|---|
| `token` | Primary key; random value identifying the request |
| `session_id` | Session it belongs to |
| `method` | `stream` or `poll` |
| `status` | `current` or `closing`; at most one `current` row per session |
| `expires_at` | Latest possible end, plus 3 seconds. Shortened to 3 seconds ahead when the row becomes `closing`. Used only if a worker stops without removing its row. |

When a worker removes its own row depends on how the request ends:

- **Replaced (`closing`)**: after its final output has been sent, so that the place is not given away while the worker is still busy.
- **Normal end**: immediately before its last output, so that the client's next poll or reconnect does not find its own finished request. Only the final write remains.
- **Client disconnected**: as soon as the worker notices. Clean-up must still run if PHP stops the script at that point.

### `signal_claims`

At most one row per session: `session_id`, `claim_token` and `expires_at`, 5 seconds ahead and renewed by each retry. It keeps the session's place while an older request closes.

### `signal_capacity`

A single row, locked while places are counted or changed. `C = W − R`.

- Each session uses the larger of 1 and its number of unexpired connection rows, if it has any row or claim.
- A connection is held only if the total, including it, is no more than `C`. Closing requests are therefore always counted.
- **Room for both:** the new request becomes `current` at once, the older one becomes `closing` and any claim is removed.
- **No room:** the older request becomes `closing`, the new one receives a claim, and it is not held. It retries with the claim after 500 ms and becomes `current` once the older row is gone.
- A later opening for the same session replaces the claim. A retry with an old claim receives `replaced`, so clients opening together settle on the newest instead of replacing each other repeatedly.
- A claim that is unknown or has expired gives `replaced` if the session has a current connection or another claim. Otherwise it is treated as a new opening.
- While a claim exists, other polls for the session are answered as `already_connected`.
- Without a current connection or claim, a session has no place and competes for one normally.

### `signal_messages`

The delivery journal.

| Field | Rule |
|---|---|
| `share_id`, `position` | Primary key; order of delivery |
| `previous_position` | Position of the item stored before this one for the same session |
| `negotiation` | Setup attempt, for connection and comparison messages; otherwise empty |
| `recipient_session_id` | The only session that may read it. An ended session may read only its own `share_rejected`. |
| `kind` | `message` or `control` |
| `body` | Exact JSON text to deliver |
| `accepted_at` | Used for retention |

Index: `recipient_session_id`, `position`.

### `signal_message_ids`

| Field | Rule |
|---|---|
| `participant_id`, `msg_id` | Primary key; kept for the life of the share |
| `session_id`, `accepted_at` | Used for the 60-second count |
| `result` | Outcome returned again for a duplicate; contains no message body or join code |

Index: `session_id`, `accepted_at`.

### `signal_join_throttles` and `signal_join_attempts`

| Field | Rule |
|---|---|
| `share_hash`, `address_hash` | Protected; unique in the throttle table |
| `consecutive_failures`, `blocked_until`, `last_attempt_at` | Throttle only. The last is used to remove the row after 24 hours. |
| `attempted_at`, `failed` | Attempt only; used for the hourly counts |

These tables do not refer to `signal_shares`, so unknown shares behave in the same way.

- The target is the `share_id` in the request, in lower-case UUID form, before hashing. The code typed is never part of the key.
- After `n` failures in a row, where `n` is at least 5, the delay is `30 × 2^(n − 5)` seconds, up to 3,600.
- The next attempt is allowed when both the delay and the hourly limit permit it. The stated retry time is the later of the two.
- A successful join resets `consecutive_failures`. An aged-out hourly attempt does not.
- An attempt blocked by the delay or hourly limit is not a new attempt or failure.

### `signal_events`

Redacted operational record: `event`, `reason`, `method`, `share_hash` and `occurred_at`. Every value except the hash and time comes from a fixed list. `direct_connected` is recorded once per person and attempt, `direct_lost` once per attempt, and `transfer_completed` when a completion report is accepted.

## Receiver states

```text
(none) ──join──> pending ──approve──> approved
                   │                    │
                   ├─reject──> rejected ├─leave────> left
                   ├─other receiver     └─2 minutes─> timed_out
                   │  approved──> superseded
                   ├─leave────> left
                   └─2 minutes─> timed_out

(An approved receiver who has stepped back has 10 minutes instead of 2.)

rejected, superseded, left, timed_out, sender_gone ──join again──> pending
```

- Approval records the share's `negotiation_position`, which is where that attempt begins.
- Approval requires `approved_participant_id` to be empty and the request to be `pending`, checked while the share is locked.
- Approving one receiver supersedes other pending requests, as PRD §4.4 requires. Requests that arrive later wait as `pending` but cannot be approved until the place is free.
- Leaving after failed recovery sets the receiver to `left` and ends the session as `failed`.
- Leaving or timing out clears `approved_participant_id`, raises `negotiation`, records its new `negotiation_position` and clears its progress fields.
- If the sender times out or leaves, an approved receiver becomes `sender_gone` and that session ends as `sender_timed_out`, `sender_left` or `sender_failed`. Pending requests stay and appear when the sender returns.
- A join made while the sender has no session is stored as `pending` without a `share_request` message.
- `closed` and `expired` shares never reopen.

## Positions and gaps

Positions are shared by the whole share, so a recipient normally sees numbers missing. Those are not gaps.

- Each item carries `previous_position`: the item stored before it for this session, or the session's `start_position` for the first. It is saved with the message, so it also exposes an item that the service failed to send.
- A client has a gap only if `previous_position` is later than the last position it applied. An item at or before that position is a repeat and is ignored.
- The service detects missing history when any message for the session after the client's position has passed its delivery limit, whether or not it has been removed.

An acknowledged position is checked as follows:

| Position | Result |
|---|---|
| At or before `applied_position` | No change |
| Later than `applied_position`, up to and including `sent_position` | Accepted |
| Later than `sent_position` | Refused as `malformed`; nothing changes |
| From this participant's earlier session, on stream or poll | `resync` |

Acknowledgement is cumulative: it covers every item for this recipient up to that position. The number itself need not belong to one of the recipient's items, because a `resync` can use any position. `sent_position` includes the positions of `state` and `resync`.

## Starting a new setup attempt

One rule, applied while the share is locked, decides whether a recovery starts a new attempt:

1. It applies only to an approved peer whose request becomes the held connection.
2. The peer must have lost its page, or setup must be unfinished. A peer has lost its page if it sends no position but has already acknowledged something or used the current attempt in this session.
3. If `negotiation_used` equals the current `negotiation`, raise `negotiation`, clear its progress fields, record `negotiation_position` and send `restart` to both peers.
4. Otherwise do not raise it. The peer has not used the current attempt, so it can join it from the beginning.

After either result, `resync` gives the position just before `negotiation_position`. The peer therefore receives any offer already waiting. If part of that history is no longer available, the attempt counts as used and is raised.

| Recovering peer | Result | Offer |
|---|---|---|
| Has used the current attempt | New attempt | Sender makes a new one |
| Has not used it, and an offer exists | Joins the current attempt | Existing offer is delivered |
| Has not used it, and no offer exists | Joins the current attempt | Sender makes the first one |
| Has not used it, but its history is no longer available | New attempt | Sender makes a new one |
| Setup is complete and the page is still open | No change | None |
| Reports that the direct connection of the current attempt is lost | New attempt | Sender makes a new one |

When both peers recover together, the first raises the attempt. The second has not used the new attempt, so it joins it. A recovery that does not meet rules 1 and 2 changes no attempt and uses the latest position. A `lost` report is separate from these rules and is defined below.

## Stepping back

A peer reports its direct connection with a `ping` that carries `Raven-Direct` and `Raven-Negotiation`. The share is locked while the report is handled.

| Report | Condition | Effect |
|---|---|---|
| `connected` | Current attempt, confirmed by both peers | Sets `direct_negotiation` and extends `present_until`. The client then closes its own held request. |
| `connected` | Current attempt, not confirmed by both | Refused as `not_ready` |
| `lost` | Current attempt, which this peer has used | Starts a new attempt and sends `restart` to both peers. The answer has `direct: false`. |
| `lost` | Current attempt, not used by this peer | Refused as `not_ready` |
| `lost` | Completion already accepted for this attempt | No new attempt; the answer has `direct: false` |
| Either | Earlier attempt | Changes nothing except contact; the answer has `direct: false` |
| Either | Later attempt | Refused as `not_ready` |

The service does not close the held request itself. Doing so would send `replaced` and move the client to polling. A stream's place is freed within about 2 seconds of the client closing it. A client that is polling lets its current poll finish, which takes up to 8 seconds.

`present_until` decides every timeout. It replaces calculations from `last_contact_at`.

| Event | `present_until` |
|---|---|
| Session starts, or any contact | 2 minutes from now, unless it is already later |
| `connected` accepted | 10 minutes from now |
| New attempt starts | 2 minutes from now, for each peer that had stepped back |

- Ordinary contact never shortens it. Otherwise a request from the user's other tab would cut a direct period short.
- The new-attempt rule prevents a quiet peer from being timed out at once because its last check-in was more than 2 minutes ago. The 60-second interval lets it learn of the new attempt in time.
- The check-in interval must stay below the reconnection period, which must stay below the direct period. The configuration check enforces this.
- A direct period of 10 minutes equals the message retention period. A returning peer whose messages have expired receives `resync` as usual.

## Transfer gate

The service cannot see the direct connection, so two confirmations do not prove that a transfer has begun.

- A transfer is active only while `active_transfer_negotiation` equals the current `negotiation`, the share is open and the receiver is approved.
- The gate may open only after both peers have confirmed the attempt. It closes when completion is accepted, a new attempt starts, the pairing ends or the share ends.
- A report for an attempt that equals `completed_negotiation` is checked first. It returns `duplicate: true`, even though the gate has closed, and has no other effect.
- In Phase 002 nothing opens the gate in normal use, so all completion reports are refused as `not_ready`.
- The `signal:test-transfer` command opens it for contract tests. It works only where test principals are allowed and has no web endpoint.
- Phases 003 and 004 replace this command with the real rule, based on an accepted manifest.

## Transaction rules

**Step A: apply what is overdue, then commit**

1. Lock rows in this order: principal, share, join throttle, session, capacity.
2. End an expired share and any session whose `present_until` has passed, and store the notices.
3. Check membership, role, any acknowledged position and, for connection, comparison and completion messages, approval. If one fails, skip the next point and refuse after the commit.
4. If the session is still active and the message is not `share_join`, update `last_contact_at` and `present_until`. A join checks its code in step B, and only a successful join sets contact.
5. Commit. A later refusal cannot undo this.

**Step B: handle the request in a second transaction**

1. Take the same locks in the same order and check again for anything overdue. If something is, return to step A.
2. Check membership, role and approval again, because they may have changed.
3. Return the saved result if the message identifier is already known.
4. Check state and negotiation number.
5. Check limits. A batch that would exceed 200 candidates is refused whole, with the number remaining.
6. Store the identifier, change state, assign the position and store the message.
7. Commit, then acknowledge.

- An overdue session is never revived. Contact is presence only. It never changes the share, approval, setup attempt, positions or messages.

| Outcome of the request | Counts as contact |
|---|---|
| Accepted, or a repeated message | Yes |
| Refused as `limit_exceeded`, `capacity` or `state_conflict` | Yes: a current member sent a valid request at the wrong time |
| Refused as `insecure_transport`, `oversized`, `unauthenticated`, `malformed`, `unsupported_version` or `access_denied` | No. These checks, including role, approval and acknowledged position, finish before contact is updated. A failed join never updates it. |

- A refusal rolls back step B, except for join attempt and lock records. Its operational event is then written separately.
- The three-session count includes only active sessions whose `present_until` has not passed, on an open, unexpired share. Peers that have stepped back are counted. Vanished sessions on other shares therefore do not block a new one, and those shares need no lock.
- A stream, a poll and a join all start sessions through the same admission step. It locks the principal, counts sessions and adds the new one in one transaction.

## Retention

| Data | Kept for |
|---|---|
| Messages: delivery | Never delivered more than 10 minutes after acceptance, or after the share ends. An unread `share_rejected` outlives its session but follows the same rule. |
| Messages: removal | Starts with the next signaling request to any share, in batches. The scheduled clean-up removes everything left. |
| Session end reasons | Until the share's records are removed |
| Accepted identifiers | Until the share ends |
| Join attempts | 1 hour |
| Join throttles | 24 hours after the last attempt |
| Operational events | Test data only. A production period must be agreed first. |

Every read checks the delivery limit, so an expired message is never sent even if its row still exists. Removal happens in batches of up to 100 rows, across all shares, during normal requests. `trimmed_position` is updated in the same transaction.

An idle service receives no requests, so its rows would remain. The `signal:prune` command removes all expired rows. Before real data is used, the host must run it at least every 15 minutes as a scheduled task. Expired connection details are then removed within 25 minutes of acceptance. This is a privacy control and needs no permanent process. Delivery stays correct without it.
