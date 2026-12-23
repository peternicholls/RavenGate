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
| `offer_accepted` | Whether an offer was accepted in this attempt |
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
| `applied_position` | Last acknowledged position; never decreases |
| `trimmed_position` | Highest position removed from this session's messages |
| `last_contact_at` | Updated on requests and at least every 10 seconds by a live stream |

### `signal_connections`

One current held request per session.

| Field | Rule |
|---|---|
| `session_id` | Primary key |
| `token` | Random value identifying the current request |
| `method` | `stream` or `poll` |
| `expires_at` | Latest possible end, plus 3 seconds. Later rows do not count towards capacity. |

### `signal_capacity`

A single row, locked while a connection is counted and added.

### `signal_messages`

The delivery journal.

| Field | Rule |
|---|---|
| `share_id`, `position` | Primary key; order of delivery |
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

- Approval requires `approved_participant_id` to be empty and the request to be `pending`, checked while the share is locked.
- Approving one receiver supersedes other pending requests, as PRD §4.4 requires. Requests that arrive later wait as `pending` but cannot be approved until the place is free.
- Leaving or timing out clears `approved_participant_id`, raises `negotiation` and clears its progress fields.
- If the sender times out or leaves, an approved receiver becomes `sender_gone` and that session ends as `sender_timed_out` or `sender_left`. Pending requests stay and appear when the sender returns.
- A join made while the sender has no session is stored as `pending` without a `share_request` message.
- `closed` and `expired` shares never reopen.

## Transaction rules

**Step A: apply what is overdue, then commit**

1. Lock rows in this order: principal, share, join throttle, session, capacity.
2. End an expired share and any session whose last contact is more than 2 minutes old, and store the notices.
3. Commit. A later refusal cannot undo this.

**Step B: handle the request in a second transaction**

1. Take the same locks in the same order and check again for anything overdue. If something is, return to step A.
2. Check membership and role.
3. Return the saved result if the message identifier is already known.
4. Check state and negotiation number.
5. Check limits. A batch that would exceed 200 candidates is refused whole.
6. Store the identifier, change state, assign the position and store the message.
7. Commit, then acknowledge.

- `last_contact_at` is updated only for a session that is still active after step A. An overdue session is never revived.
- A refusal rolls back step B, except for join attempt and lock records. Its operational event is then written separately.
- The three-session count includes only active sessions with contact in the last 2 minutes on an open, unexpired share. Vanished sessions on other shares therefore do not block a new one, and those shares need no lock.

## Retention

| Data | Kept for |
|---|---|
| Messages | 10 minutes, and never after the share ends. An unread `share_rejected` outlives its session but follows the same rule. |
| Session end reasons | Until the share's records are removed |
| Accepted identifiers | Until the share ends |
| Join attempts | 1 hour |
| Join throttles | 24 hours after the last attempt |
| Operational events | Test data only. A production period must be agreed first. |

Removal happens in small batches during normal requests. `trimmed_position` is updated in the same transaction. An optional command does the same work but correct behaviour does not depend on it.
