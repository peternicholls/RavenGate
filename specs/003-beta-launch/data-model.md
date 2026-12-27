# Beta identity and lifecycle data

The [Phase 002 model](../002-signaling-control-plane/data-model.md) remains the basis for transactions, request delivery, roles and presence.

| Entity | Authority and state | Disposal |
|---|---|---|
| Web login | Issuer and subject identify one person. Verified email drives eligibility and peer display. Encryption at rest, HTTP-only cookie and at most eight hours from authentication. No provider token in client storage. | Invalidate on logout. Expired server sessions collected on the next cleanup. |
| Share grant | One account session, role, UUID, expiry and opt-in mode. Does not prove membership. | In memory only, expires within 15 minutes or with the login. |
| Share | One owner, 24-hour deadline, protected join code, creation time, lock state, attempts and at most one approved receiver. | Expire or close atomically. Purge with dependants after the original 24-hour window. |
| Request | Verified identity, fresh request ID and role. Pending → approved, rejected, superseded or ended. | Remove when the share is purged. Keep display identity encrypted. |
| Attempt | One negotiation. Only the sender can approve. Two distinct affirmative comparisons are needed. A negative invalidates, counted once per attempt. Three failures lock. Silence ends without adding a mismatch. | Only state is stored. The comparison code never leaves the browsers via RavenGate. |
| Transfer | One active negotiation after manifest acceptance. Receiver-only completion closes once. A stale or revoked grant cannot attest. | No manifest, filename, file hash, keys or bytes at the server. |
| Operational events | Event, time, category and keyed share reference only. | Beta default seven days. No live backup until expiry policy is configured. |

Prune every 15 minutes. See [ADR 011](../../Devdocs/adr/011-privacy.md) for remaining production decisions.
