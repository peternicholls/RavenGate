# Using the signaling service in Phases 003 and 004

For developers. The contract is in [http-api.md](../../specs/002-signaling-control-plane/contracts/http-api.md), [messages.md](../../specs/002-signaling-control-plane/contracts/messages.md) and [principal.md](../../specs/002-signaling-control-plane/contracts/principal.md). `ContractTest` checks the service against it. All limits and timings are in [signaling-protocol.json](../../shared/signaling-protocol.json), which both the service and the browser read. The [diagrams](diagrams.md) show the workflow and the states.

## Use the browser client

Use [`SignalingClient`](../../frontend/src/lib/signaling/client.ts). It handles streams, polling, reconnecting, retries, pacing and tabs. Do not call the endpoints directly.

```ts
const client = new SignalingClient({
	shareId,
	role: 'sender',
	principal: () => authorizationHeader(), // called for every request, so return a current one
	tabs: createTabs(`${shareId}:${role}:${userId}`), // tabs with the same name share one connection
	onState, onMessage, onControl, onOfferNeeded, onStatus, onEnd, onError, onWarning
});

await client.send('share_created', {}); // or share_join, with { code }
client.start();
```

| You must | Because |
|---|---|
| Call `start()` after `share_created` or `share_join` has been accepted | Until then there is no session to receive |
| Finish applying a message before `onMessage` returns, and throw if it fails | The client acknowledges it only then. An error causes a resynchronisation. |
| Create the offer in `onOfferNeeded`, on a new `RTCPeerConnection` | It is called once for each setup attempt, including after a reload. It may wait for `send()`. |
| Let `onOfferNeeded` fail if no offer can be made | If that attempt is still current, the client leaves the share and reports `offer_failed` |
| Drop the old connection on a `restart` control | It belongs to an earlier attempt. The control arrives before `onOfferNeeded` asks for the new one. |
| Send candidates with `sendCandidates()` | It splits them to fit the size limits |
| Check the outcome of `send()` | `refused` and `dropped` do not stop the client; `failed` means that it has stopped |
| Show `onError`, `onEnd` and `onWarning` to the user, with `describeError`, `describeEnd` and `describeWarning` | The client never fails silently |
| Offer "Use this tab" on a `replaced` control | Another tab or browser is connected instead. This also applies after stepping back. |
| Call `useThisTab()` only when the user asks | Otherwise tabs take the stream from each other repeatedly |
| Call `leave()` when the user leaves | Otherwise the other person waits 2 minutes to be told |

Extra tabs receive every message through `onMessage` too. Only the tab with the connection should own the `RTCPeerConnection`. In the others, the status is `following`.

- Every tab applies messages one at a time, in order. A tab that takes over first finishes the message that it is applying, so `onMessage` must always finish.
- If `onMessage` fails in a following tab, that tab reports the warning `tab_incomplete` and carries on. If it later takes over, it resynchronises.

## Replace test principals with real sign-in (Phase 003)

1. Write a class that implements [`PrincipalVerifier`](../../backend/app/Signaling/PrincipalVerifier.php). Return a `Principal`, or throw `Refusal::unauthenticated()`.
2. Bind it in `AppServiceProvider` in place of `NoPrincipalVerifier`.
3. Keep test principals for the `testing` and `acceptance` environments only.

- The `Principal` names one share and role. **Phase 003 decides who may hold a principal for a share**, and must limit how many shares a person can create. This feature does not limit that.
- `authenticated_at` must be the time of the real sign-in, not of a token refresh. A later value unlocks a locked share.
- The verifier runs for every request, so it should not call the identity provider each time.
- A stream ends when `session_expiry` passes. Return a new principal from the client's `principal` function before then.

Phase 003 also adds: closing a share, retiring its code, replacing a receiver who is still present, and counting failed comparisons. `sas_confirm` with `confirmed: false` is only passed on for now.

## Supply the rule for the transfer gate (Phases 003 and 004)

`transfer_complete` is refused as `not_ready` until something opens the gate. In this feature only a synthetic test can do so, through `signal:test-transfer`.

You must decide when a transfer has really started, such as when the receiver accepts a manifest, and call [`TransferGate::open()`](../../backend/app/Signaling/TransferGate.php) at that point, with the share locked. Two confirmations are required but do not prove that a transfer has begun. The service cannot see the direct connection, so a completion report is the receiver's statement and not proof.

## Step back once the browsers are connected (Phases 004 and 005)

The service only brokers the connection. Once two browsers are connected directly, the client closes its connection to the service and checks in every 60 seconds. The rules are under [Stepping back](../../specs/002-signaling-control-plane/data-model.md#stepping-back).

| When | Do this |
|---|---|
| The data channel opens | Call `directConnected(attempt)`. You may call it before the comparison: the client waits until both people have confirmed. |
| The direct connection fails for good | Call `directLost(attempt)`. One new attempt starts, and `onOfferNeeded` is called on the sender's side. The approval stands, but both people must confirm again. |
| The receiver has verified every file | The receiver sends `transfer_complete`, then each side calls `leave()` |
| The user gives up | Call `leave()` |

- `attempt` is the setup attempt that the `RTCPeerConnection` was made for: the number given to `onOfferNeeded`, or `payload.negotiation` of the offer. An old connection can close after a new attempt has started, and the client ignores news of it.
- The status is `direct` while the client has stepped back.
- **Do not stop a transfer because of the service.** A failed check-in changes nothing. If `onEnd` or `onError` arrives while the direct connection still works, let the transfer finish. After that, a lost connection cannot be repaired without joining again.
- The place is kept for **10 minutes** after each check-in. If a sleeping device misses that, the receiver must join and be approved again. Test long transfers in a hidden tab and on a sleeping device.
- Until a client has stepped back, the ordinary limit applies: **2 minutes** without contact ends its place.
- Reports are statements by a browser, not proof. Do not use them to decide that a transfer has started or finished.
- If another browser takes over while this one has stepped back, this client finds out at its next check-in or when it reports a loss. It then polls and reports `replaced`. If it had only just closed its own connection, it first makes sure that the service is not still counting that one. This takes a few seconds.
- A brief interruption may repair itself. Phase 005 must decide how long to wait before calling `directLost(attempt)`.
- The other browser may not notice a loss. It then learns of the new attempt at its next check-in, up to 60 seconds later.

## What is acknowledged

This feature acknowledges **setup messages only**: each is stored before it is accepted, sent again until it is applied, and applied once. It gives no assurance about files. Phase 004 must acknowledge, retry and verify file chunks itself.

## Limits that affect design

- Setup messages: 60 a minute for each person in each share. Do not use them for progress updates.
- Candidates: 200 for each person for the life of the share, including after joining again.
- Active shares: 3 for each person.
- Complete message: 8,192 bytes, including connection details.
- Each setup attempt takes one offer and one answer. An ICE restart therefore needs a new attempt and a new comparison. Phase 005 must decide how to handle this.
