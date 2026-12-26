# Contract: HTTP API

All endpoints use HTTPS. [endpoints.json](endpoints.json) is the complete approved list. [messages.md](messages.md) defines message content and [principal.md](principal.md) defines access.

## Request headers

| Header | Used on | Meaning |
|---|---|---|
| `Authorization` | All signaling requests | Principal |
| `Raven-Share` | Stream, poll, leave | Share identifier |
| `Last-Event-ID` | Stream, poll | Resume after this applied position. Absent means no position. |
| `Raven-Applied` | Messages, leave | Acknowledges the last applied position |
| `Raven-Resync: 1` | Stream, poll | Ask for a resynchronisation |
| `Raven-Claim` | Stream | Claim token from a `replacing` response |
| `Raven-Leave-Reason` | Leave | Optional reason: `user` or `recovery_failed` |
| `Raven-Negotiation` | `transfer_complete`, and `ping` with `Raven-Direct`; required on both | Setup attempt being reported |
| `Raven-Direct` | `ping` messages only; optional | `connected` or `lost`: the state of this browser's direct connection |

`Last-Event-ID` also acknowledges the position. The [data model](../data-model.md#positions-and-gaps) defines which positions are accepted. No signaling endpoint accepts query parameters.

## `POST /signal/messages`

The body is one message envelope. Success is returned only after storage:

```json
{ "accepted": true, "msg_id": "UUID", "duplicate": false, "result": {} }
```

`result` contains `code` for a new share, `request_id` for a join, and `pong` for a ping. The code is shown once. A repeated `share_created` returns `duplicate: true` and a newly generated code only if no one has asked to join. This lets a sender recover from a lost response without storing the code.

### Reporting a direct connection

A `ping` with `Raven-Direct` reports the direct connection and also serves as the check-in while a client has stepped back. The [data model](../data-model.md#stepping-back) defines when a report is accepted. Its `result` contains `pong` and:

| Field | Meaning |
|---|---|
| `direct` | `true`: the client may do without a held connection. `false`: connect again. |
| `waiting` | Items are stored after the position in `Raven-Applied`. Collect them with a poll. |
| `replaced` | Only relevant when `direct` is `false`. Another tab or browser holds this user's connection, so continue by polling and do not open a stream. The service may still be counting a stream that the client closed less than 3 seconds ago. In that case only, a poll that is held shows that nobody took over, and the client may stream again. |
| `next_ping_ms` | When to check in again; at present 60,000 |

`Raven-Direct` with any other message or value is refused as `malformed`. A plain `ping` is unchanged. Reports count towards the 60 messages a minute.

A sender must connect to receive messages before sending anything except `share_created`.

## `GET /signal/stream`

Returns `text/event-stream`:

```text
id: 42
event: item
data: {"position":42,"previous_position":39,"kind":"message","body":{"type":"sdp_offer", ...}}

event: item
data: {"position":null,"previous_position":null,"kind":"control","body":{"type":"replaced"}}
```

Stream and poll items have the same format. `body` holds the peer's envelope text unchanged.

- An `id` appears on every item with a position, including `state` and `resync`.
- [Messages](messages.md#which-position-a-client-starts-from) defines what is sent first and how an ended session is reported.
- A comment is sent at least every second so that closed connections are noticed.
- The stream ends after a random 25–55 seconds. This is normal and the client reconnects at once.
- The principal's expiry is checked before each item and at least every 250 ms. At expiry the stream ends without sending more items, and the next request is refused.
- A newer stream takes over the session's place even at full capacity. If the older request must close first, the response is 503 `capacity` with `reason: "replacing"`, a `claim` and `retry_after_ms: 500`. The client retries with `Raven-Claim`. A claim that has itself been replaced returns a single `replaced` item and closes.
- More than 10 openings in a minute for one session gives `limit_exceeded`.

## `GET /signal/poll`

Waits up to 8 seconds, then returns:

```json
{
  "items": [
    { "position": 42, "previous_position": 39, "kind": "message", "body": {} }
  ],
  "held": true,
  "retry_after_ms": 0,
  "reason": null
}
```

- If the principal expires while it waits, it returns `unauthenticated` with no items.
- It returns as soon as any item is available, with at most 50 items.
- If the user already holds a connection for this share, it returns at once with `reason: "already_connected"` and `retry_after_ms: 2000`.
- If capacity is full, it returns at once with `reason: "capacity"` and a retry time of 10–15 seconds.
- A new stream ends a waiting poll at once with `reason: "already_connected"`.

## `POST /signal/leave`

Has no body. The optional header `Raven-Leave-Reason` is `user`, the default, or `recovery_failed`. It ends the session, frees the approved place and tells the others as [messages](messages.md#who-is-told-when-someone-goes) defines. Repeating it has no further effect.

## Refusals

```json
{
  "error": {
    "category": "limit_exceeded",
    "limit": "messages",
    "retryable": true,
    "retry_after_ms": 1200
  }
}
```

| Status | Category | Used for |
|---|---|---|
| 400 | `malformed` | Invalid JSON, fields, headers or payload |
| 400 | `unsupported_version` | Unknown protocol version |
| 401 | `unauthenticated` | Missing, invalid or expired principal |
| 403 | `insecure_transport` | Request without encryption |
| 403 | `access_denied` | Wrong share, role, code or approval; unknown or locked share |
| 409 | `state_conflict` | Not allowed in the current state, such as a second approval |
| 410 | `share_ended` | Share closed or expired; members only |
| 413 | `oversized` | Message, candidate or batch too large |
| 429 | `limit_exceeded` | Message, candidate, session or join limit |
| 503 | `capacity` | No stream capacity, or an older stream is still closing |

Limit refusals behave as follows:

| `limit` | `retryable` | `retry_after_ms` | Meaning |
|---|---|---|---|
| `messages` | true | Yes | The rolling minute is full |
| `stream_openings` | true | Yes | Too many streams were opened this minute |
| `join_attempts` | true | Yes | Later of the backoff and the hourly limit |
| `sessions` | false | No | Another session must end first |
| `candidates` | false | No | The lifetime allowance is too small for this batch. `remaining` gives the number left. |

A `state_conflict` includes a `reason`:

| `reason` | Meaning | Client action |
|---|---|---|
| `old_negotiation` | The message belongs to an earlier setup attempt | Drop it and carry on. The `restart` is already on its way. |
| `already_approved` | Another receiver holds the place | Tell the user. The approved pair is unaffected. |
| `not_pending` | The request has already been decided or has ended | Refresh the displayed request |
| `not_ready` | The message came too early, such as an answer without an offer, or completion when no transfer is active | Stop and report a client error |
| `already_sent` | This attempt already has an offer or an answer | Drop it and carry on |
| `no_session` | The participant is not connected | Connect, then send again. A receiver whose session ended must join again. |

Checks run in this order: encryption, size, principal, JSON, version, fields, share and role, duplicate, state, limits. Refusals never repeat submitted content. Every refusal includes `retryable`. `retry_after_ms` appears only when waiting can help, with a matching `Retry-After` header in whole seconds.

## Client behaviour

| Response | Client action |
|---|---|
| Network failure or other 5xx | Retry with the same `msg_id`, from 0.5 to 15 seconds, until 2 minutes after the first send |
| 2 minutes since the first send, or a stated wait that would pass it | Stop, leave if possible and report the outcome as FR-043 requires |
| `capacity`, or `limit_exceeded` with `retryable: true` | Wait for the stated time. For a message, the wait counts towards its 2 minutes. |
| `join_attempts` limit | Show the user when they can try again. Do not retry automatically. |
| `candidates` limit | Send only as many as `remaining`, then stop sending candidates. Continue the exchange. |
| `sessions` limit | Ask the user to close another share. Do not retry automatically. |
| `replaced` | Continue by polling. Do not reopen a stream without a user action. |
| Stream blocked by the network | Switch to polling. The provisional target is 10 seconds. |
| `state_conflict` | Follow the `reason` table above. Never resynchronise because of it. |
| Other 4xx | Stop and report a clear error |
| Three failed recoveries in a row | Call leave, then show a clear error |
| 2 minutes without contact, when not stepped back | Stop and explain that the place was released |

While stepped back, these rules replace those above:

| Event | Client action |
|---|---|
| Time to check in | Send one `ping` with `Raven-Direct: connected`. Do not retry before the next interval. |
| No response, or a 5xx, `capacity`, `limit_exceeded` or `unauthenticated` refusal | Keep the direct connection. Try again at the next interval, with a current principal. |
| `no_session`, for a sender | Tell the application that the session timed out, and stop contacting the service. A poll would start a new session. |
| Any other refusal | Keep the direct connection. Poll once to find out whether the session has ended. |
| `direct: true`, `waiting: true` | Poll until everything is collected, then carry on |
| `direct: false` | Connect again. If `replaced` is true, do so by polling, with the exception given [above](#reporting-a-direct-connection). |
| `session_ended` | Tell the application, and stop contacting the service. Do not close the direct connection. |
| The direct connection is lost | Send `Raven-Direct: lost`, with the normal retries and 2-minute limit, then connect again |
| The user finishes or gives up | The receiver sends `transfer_complete` if every file was verified. Each peer then calls leave. |

The client sends one message at a time, in order. Later messages wait until the current one is acknowledged or refused, so an offer always comes before its candidates. The 2 minutes start when a message is first sent, not while it waits in the queue. The client spaces its messages to stay within 60 a minute, so throttling should be rare.
