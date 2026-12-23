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

`Last-Event-ID` also acknowledges the position. A position beyond any sent to the session is refused as malformed. No signaling endpoint accepts query parameters.

## `POST /signal/messages`

The body is one message envelope. Success is returned only after storage:

```json
{ "accepted": true, "msg_id": "UUID", "duplicate": false, "result": {} }
```

`result` contains `code` for a new share, `request_id` for a join, and `pong` for a ping. The code is shown once. A repeated `share_created` returns `duplicate: true` and a newly generated code only if no one has asked to join. This lets a sender recover from a lost response without storing the code.

A sender must connect to receive messages before sending anything except `share_created`.

## `GET /signal/stream`

Returns `text/event-stream`:

```text
id: 42
event: message
data: {"type":"sdp_offer", ...}

event: control
data: {"type":"replaced"}
```

- An `id` appears on every item with a position, including `state` and `resync`.
- [Messages](messages.md#which-position-a-client-starts-from) defines what is sent first and how an ended session is reported.
- A comment is sent at least every second so that closed connections are noticed.
- The stream ends after a random 25–55 seconds. This is normal and the client reconnects at once.
- If the principal expires, the stream ends and the next request is refused.

## `GET /signal/poll`

Waits up to 8 seconds, then returns:

```json
{
  "items": [
    { "position": 42, "kind": "message", "body": {} }
  ],
  "held": true,
  "retry_after_ms": 0,
  "reason": null
}
```

- It returns as soon as any item is available, with at most 50 items.
- If the user already holds a connection for this share, it returns at once with `reason: "already_connected"` and `retry_after_ms: 2000`.
- If capacity is full, it returns at once with `reason: "capacity"` and a retry time of 10–15 seconds.
- A new stream ends a waiting poll at once with `reason: "already_connected"`.

## `POST /signal/leave`

Has no body. It ends the session, frees the approved place and tells the peer. Repeating it has no further effect.

## Refusals

```json
{ "error": { "category": "limit_exceeded", "retry_after_ms": 1200 } }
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
| 503 | `capacity` | No stream capacity |

Checks run in this order: encryption, size, principal, JSON, version, fields, share and role, duplicate, state, limits. Refusals never repeat submitted content. `retry_after_ms` appears only when waiting can help, with a matching `Retry-After` header in whole seconds.

## Client behaviour

| Response | Client action |
|---|---|
| Network failure or other 5xx | Retry with the same `msg_id`, from 0.5 to 15 seconds |
| `limit_exceeded` or `capacity` | Wait for the stated time |
| `replaced` | Continue by polling. Do not reopen a stream without a user action. |
| Stream blocked by the network | Switch to polling within 10 seconds |
| `state_conflict` | Resynchronise |
| Other 4xx | Stop and report a clear error |
| 2 minutes without contact | Stop and explain that the place was released |
