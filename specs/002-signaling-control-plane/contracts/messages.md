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
| `transfer_complete` | Approved receiver | `{ "transfer_id": UUID }` |
| `ping`, `pong` | Either participant | `{}` |

- Unknown payload fields are refused as malformed.
- The service creates the envelope for `share_request`. It also creates `share_rejected` for a receiver whose request was superseded.
- A `ping` is answered with a `pong` in the response. Neither is delivered to the peer.
- `transfer_complete` is only passed on. Phase 003 defines closure.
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
| `resync` | New position | Retained history is incomplete. Includes the current state. |
| `restart` | Yes | Drop the current setup attempt. Includes the new `negotiation`. |
| `peer_left` | Yes | The peer left or timed out. Includes `reason` and, for a receiver, `request_id`. |
| `share_locked` | Yes | Sent to the sender. New joins are blocked until sign-in is repeated. |
| `session_ended` | No | This session is over. Includes the `reason` from the [data model](../data-model.md). |

`state` and `resync` carry the following, with their own `type`:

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
| No position; nothing acknowledged in this session | `state` at the session's start position, then all later messages |
| No position; something already acknowledged, such as after a page refresh | `resync`, never old setup messages |
| A position from an earlier session | `resync` |
| A current position with complete history | All later messages |
| Any position with history missing for this session | `resync` |

A `resync` restarts unfinished setup only when that request becomes the user's held connection. An extra tab's poll receives the state without disturbing the active tab.

A join made while the sender is away appears in `pending_request_ids` when the sender connects. A client ignores a `share_request` it already knows from `state`.

## How a session ends

- The sender starts a session by connecting. A receiver starts one only by joining.
- When a session ends, its held request delivers any unread `share_rejected`, then `session_ended`, and closes.
- If no request was held, the receiver's next stream or poll returns the same items at once. This needs no session place or held connection.
- An unread `share_rejected` is available for 10 minutes. The end reason remains available until the share's records are removed.
- When a share closes or expires, held requests receive `session_ended`. Later requests from members get `share_ended`.

## Recovery

1. A client with an older position than the service retains receives `resync`.
2. A client that has lost its position or cannot apply a message asks for a resynchronisation.
3. If setup was unfinished, both peers receive `restart` and the sender creates a new offer.
4. Messages with an old `negotiation` are refused as `state_conflict`.
5. After three failed recoveries in a row, the client leaves and shows an error.
