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
| `end_reason` | `left`, `timed_out`, `rejected`, `superseded`, `sender_left`, `sender_timed_out`, `closed` or `expired` |
| `start_position` | Messages at or before this belong to an earlier session |
| `last_position` | Last item stored for this session; starts at `start_position` |
| `sent_position` | Highest position sent to this client, saved before it is sent |
| `applied_position` | Last acknowledged position; never decreases or exceeds `sent_position` |
| `negotiation_used` | Last attempt in which this participant sent or acknowledged a connection or comparison message |
| `trimmed_position` | Highest position removed from this session's messages |
| `last_contact_at` | Updated on requests and at least every 10 seconds by a live stream |
| `opening_window_at`, `stream_openings` | Start and count of the current minute's stream openings; at most 10 |

### `signal_connections`

One current held request per session.

| Field | Rule |
|---|---|
| `session_id` | Primary key |
| `token` | Random value identifying the current request |
| `method` | `stream` or `poll` |
| `expires_at` | Latest possible end, plus 3 seconds. Later rows do not count towards capacity. |

### `signal_capacity`

A single row, locked while a connection is counted and added. A session that already has an unexpired connection row replaces its token without a new count, so replacement works at full capacity.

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
| `consecutive_failures`, `blocked_until` | Throttle only |
| `attempted_at`, `failed` | Attempt only; used for the hourly counts |

These tables do not refer to `signal_shares`, so unknown shares behave in the same way.

- The target is the `share_id` in the request, in lower-case UUID form, before hashing. The code typed is never part of the key.
- After `n` failures in a row, where `n` is at least 5, the delay is `30 × 2^(n − 5)` seconds, up to 3,600.
- The next attempt is allowed when both the delay and the hourly limit permit it. The stated retry time is the later of the two.
- A successful join resets `consecutive_failures`. An aged-out hourly attempt does not.
- An attempt blocked by the delay or hourly limit is not a new attempt or failure.

### `signal_events`

Redacted operational record: `event`, `reason`, `method`, `share_hash` and `occurred_at`. Every value except the hash and time comes from a fixed list.

## Receiver states

```text
(none) ──join──> pending ──approve──> approved
                   │                    │
                   ├─reject──> rejected ├─leave────> left
                   ├─other receiver     └─2 minutes─> timed_out
                   │  approved──> superseded
                   ├─leave────> left
                   └─2 minutes─> timed_out

rejected, superseded, left, timed_out, sender_gone ──join again──> pending
```

- Approval records the share's `negotiation_position`, which is where that attempt begins.
- Approval requires `approved_participant_id` to be empty and the request to be `pending`, checked while the share is locked.
- Approving one receiver supersedes other pending requests, as PRD §4.4 requires. Requests that arrive later wait as `pending` but cannot be approved until the place is free.
- Leaving or timing out clears `approved_participant_id`, raises `negotiation`, records its new `negotiation_position` and clears its progress fields.
- If the sender times out or leaves, an approved receiver becomes `sender_gone` and that session ends as `sender_timed_out` or `sender_left`. Pending requests stay and appear when the sender returns.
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

When both peers recover together, the first raises the attempt. The second has not used the new attempt, so it joins it. A recovery that does not meet rules 1 and 2 changes no attempt and uses the latest position.

## Transaction rules

**Step A: apply what is overdue, then commit**

1. Lock rows in this order: principal, share, join throttle, session, capacity.
2. End an expired share and any session whose last contact is more than 2 minutes old, and store the notices.
3. If the principal and membership are valid and the session is still active, update `last_contact_at`.
4. Commit. A later refusal cannot undo this.

**Step B: handle the request in a second transaction**

1. Take the same locks in the same order and check again for anything overdue. If something is, return to step A.
2. Check membership and role.
3. Return the saved result if the message identifier is already known.
4. Check state and negotiation number.
5. Check limits. A batch that would exceed 200 candidates is refused whole, with the number remaining.
6. Store the identifier, change state, assign the position and store the message.
7. Commit, then acknowledge.

- Any request with a valid principal and membership counts as contact, even if it is then refused for a limit, state or capacity. An overdue session is never revived.
- A refusal rolls back step B, except for join attempt and lock records. Its operational event is then written separately.
- The three-session count includes only active sessions with contact in the last 2 minutes on an open, unexpired share. Vanished sessions on other shares therefore do not block a new one, and those shares need no lock.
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
