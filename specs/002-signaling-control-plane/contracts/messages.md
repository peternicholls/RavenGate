# Contract: Messages

## Envelope

```json
{
  "type": "sdp_offer",
  "version": 1,
  "msg_id": "UUIDv4",
  "timestamp": 1798000000000,
  "share_id": "UUIDv4",
  "payload": {}
}
```

All six fields are required and no others are allowed. `timestamp` is a whole number of milliseconds and never affects order. The peer receives the envelope exactly as it was sent.

## Payloads

| Type | Sent by | Payload |
|---|---|---|
| `share_created` | Sender | `{}` |
| `share_join` | Receiver | `{ "code": string }` |
| `share_request` | Service | `{ "request_id": UUID }` |
| `share_approved` | Sender | `{ "request_id": UUID }` |
| `share_rejected` | Sender | `{ "request_id": UUID }` |
| `sdp_offer`, `sdp_answer` | Sender; approved receiver | `{ "negotiation": integer, "sdp": string }` |
| `ice_candidate` | Either approved peer | `{ "negotiation": integer, "candidates": [object] }` with 1–20 items |
| `sas_confirm` | Either approved peer | `{ "negotiation": integer, "confirmed": boolean }` |
| `transfer_complete` | Approved receiver | `{}` |
| `ping`, `pong` | Either participant | `{}` |

- Unknown payload fields are refused as malformed.
- The service creates the envelope for `share_request`. It also creates `share_rejected` for a receiver whose request was superseded.
- A `ping` is answered with a `pong` in the response. Neither is delivered to the peer. A `ping` can also [report a direct connection](http-api.md#reporting-a-direct-connection) through headers. Its payload stays empty.
- `transfer_complete` has an empty payload, as PRD §5.3 requires. The `Raven-Negotiation` header names the setup attempt, so the service can refuse stale reports without changing the message.
- A completion report is accepted only while the [transfer gate](../data-model.md#transfer-gate) is open for that attempt. Otherwise it gives `state_conflict`. In Phase 002 only synthetic tests can open the gate.
- A second report for an attempt already completed returns `duplicate: true` and is not delivered again, even with a new `msg_id`. This is checked before the gate, which closes when the first report is accepted.
- The service cannot see the manifest or check the files. Phase 003 defines closure and Phase 004 defines when the client may report completion.
- Each setup attempt accepts one offer and one answer. Phase 005 must decide how its ICE restart fits this rule, because a new attempt also requires new confirmation.
- `confirmed: false` is only passed on in this phase. Phase 003 defines counting and locking.
- Phase 003 may add identity details to `share_request`.

## Size rules

| Item | Limit | Measured as |
|---|---|---|
| Complete message | 8,192 bytes | The request body as received |
| Candidate | 512 bytes | Compact UTF-8 JSON without escaped slashes or Unicode |
| Candidate batch | 20 items | The complete message limit also applies |

## Delivery controls

Controls are not signaling messages. They have no envelope.

| Control | Position | Meaning |
|---|---|---|
| `state` | Session start position | First item of every new session. Same content as `resync`, but does not restart setup. |
| `replaced` | No | A newer stream took over. Continue by polling. |
| `resync` | Position to continue from | Retained history is incomplete. Includes the current state. |
| `restart` | Yes | A new setup attempt has started, for example because a peer lost its page or reported that the direct connection was lost. Drop the earlier setup attempt, including its unsent messages. Includes the new `negotiation`. Ignored if the client already holds that number or a later one. |
| `peer_left` | Yes | The peer left, timed out or failed, and this session continues. Includes `reason` (`left`, `timed_out` or `failed`), the current `negotiation` and, when sent to the sender, `request_id`. If the pairing ended, the number has risen, and the next pair uses it. |
| `share_locked` | Yes | Sent to the sender. New joins are blocked until sign-in is repeated. |
| `session_ended` | No | This session is over. Includes the `reason` from the [data model](../data-model.md). |

`state` and `resync` give a new starting point, so their `previous_position` is null. They carry the following, with their own `type`:

```json
{
  "type": "resync",
  "position": 42,
  "state": {
    "share_status": "open",
    "role": "sender",
    "own_status": "active",
    "peer_present": true,
    "approved_request_id": "UUID or null",
    "pending_request_ids": [],
    "negotiation": 2,
    "setup_complete": false,
    "locked": false
  }
}
```

A receiver sees only its own request. `pending_request_ids` and `locked` appear for the sender only.

## Which position a client starts from

| Client sends | Service sends |
|---|---|
| No position; nothing acknowledged and no setup message sent in this session | `state` at the session's start position, then all later messages |
| No position; something already acknowledged or a setup message already sent, such as after a page refresh | `resync`, never old setup messages |
| A position from an earlier session | `resync` |
| A current position with complete history | All later messages |
| Any position with history missing for this session | `resync` |

The [data model](../data-model.md#starting-a-new-setup-attempt) defines when a `resync` starts a new setup attempt. Only the request that becomes the user's held connection can do so. An extra tab's poll receives the state without disturbing the active tab. A tab that takes over after setup has started, without owning the direct connection, connects with no position. The service then treats the page as lost and starts a new attempt. Before setup starts, it uses the shared position.

Opening a stream in a separate browser is a deliberate takeover and does start a new attempt.

A join made while the sender is away appears in `pending_request_ids` when the sender connects. A client ignores a `share_request` it already knows from `state`.

## While a client has stepped back

Items are stored as usual and wait for the next check-in, normally for up to 60 seconds. They include `transfer_complete`, `restart`, `peer_left` and join requests from other people. A message that is not collected within 10 minutes expires, and the client then receives `resync`. Because setup is complete and the page is open, that `resync` does not start a new attempt.

## How a session ends

- The sender starts a session by connecting. A receiver starts one only by joining.
- When a session ends, its held request delivers any unread `share_rejected`, then `session_ended`, and closes.
- If no request was held, the receiver's next stream or poll returns the same items at once. This needs no session place or held connection.
- An unread `share_rejected` is available for 10 minutes. The end reason remains available until the share's records are removed.

### Who is told when someone goes

The same sequence applies whether the person leaves, times out or gives up after failed recovery. Only the reason differs.

| Who goes | Their own session | Who is told | What they receive | Their session |
|---|---|---|---|---|
| Approved receiver | `session_ended` with `left`, `timed_out` or `failed` | Sender | `peer_left` with `request_id` | Continues; the sender may approve someone else |
| Pending receiver | As above | Sender | `peer_left` with `request_id` | Continues |
| Sender | As above | Approved receiver | `session_ended` with `sender_left`, `sender_timed_out` or `sender_failed`; no `peer_left` | Ends; the receiver must join again |
| Sender | As above | Each pending receiver | `peer_left` | Continues; the request waits for the sender to return |

- When a share closes or expires, held requests receive `session_ended`. Later requests from members get `share_ended`.

## Recovery

1. A client with an older position than the service retains receives `resync`.
2. A client that has lost its position or cannot apply a message asks for a resynchronisation.
3. A client takes the `negotiation` number in `resync` as current. The matching `restart` that may follow does not make it start again.
4. If setup was unfinished or the client lost its page, a peer that has used the current attempt starts a new one, and the sender creates a new offer. A peer that has not used it joins it from the beginning and uses the offer already there, if any. If that history is no longer available, a new attempt starts instead. Peers recovering together therefore share one new attempt.
5. Messages with an old `negotiation` are refused as `state_conflict`.
6. A client applies an item only once, using its position and `msg_id`, and acknowledges it only after applying it.
7. After three failed recoveries in a row, or if the sender's browser cannot make an offer for the current attempt, the client calls leave with the reason `recovery_failed` and the user sees an error. The peer is told as shown in [Who is told when someone goes](#who-is-told-when-someone-goes).
