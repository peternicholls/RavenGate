# Contract: Principal

Phase 002 uses a test principal. Phase 003 supplies the same fields from real sign-in without changing the signaling rules.

| Field | Meaning |
|---|---|
| `issuer`, `subject` | Together identify the user |
| `session_expiry` | Requests and streams stop at this time |
| `authenticated_at` | Time of the last sign-in; used to release a join lock |
| `share_id` | The one share this principal may use |
| `role` | `sender` or `receiver` |

`authenticated_at` is added to the fields in [ADR 006](../../../Devdocs/adr/006-boundaries.md) because the join lock lasts until the sender signs in again.

## Rules

- The principal arrives in the `Authorization` header, never in the address.
- `share_id` must match the share named in the request.
- A receiver's principal allows a join request. It does not grant approval.
- A sender request with `authenticated_at` later than the lock time releases the lock and starts a new failure count.
- A missing, malformed or expired principal gives `unauthenticated`. A wrong share or role gives `access_denied`.

## Test principals

- They are signed with a key generated for each test environment.
- They work only when the environment is `testing` or `acceptance` and the test setting is on.
- The service refuses to start if the setting is on in any other environment.
- With the setting off and no real provider, every signaling request is refused.
