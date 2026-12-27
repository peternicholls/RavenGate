# ADR 008 — Share completion and terminal lifecycle

Status: **Proposed from F4 tabletop; implementation validation pending.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/evidence/F4.md`, Constitution 1.2.0 C01/C02, PRD §4.4/§10/Appendix A.

## Decision

The control plane owns share lifecycle. It accepts only authenticated, authorized, current-state commands and applies each transition atomically with its redacted audit event.

- Join codes remain usable for access requests until expiry/closure; only one receiver can be approved and approval replacement invalidates pending requests.
- SAS mismatch immediately terminates the attempt and increments once per distinct comparison. Reports from both peers and retries deduplicate to that attempt. Silence/time-out terminates without increment. Failure three locks joins. Authenticated sender unlock resets count only on a live share. Regeneration retires the old code and creates a new share at zero.
- Expiry and manual close are terminal. No late approval, unlock, reconnect, retry or completion event can reopen the share.
- Per-file verification never closes the share. Once all files in the active accepted manifest are verified, only the approved receiver may send `transfer_complete`. The server checks identity, share, transfer and lifecycle state, then atomically closes/invalidate once. Missing reports never infer completion; duplicate accepted reports are no-ops; stale or premature reports are rejected.
- Receiver completion is an attestation. The server cannot independently observe file verification and must not describe it as server-verified.

## Validation

F4 is a tabletop policy check only. Implement transaction/race tests for duplicate SAS reports, third-failure lock, unlock versus expiry, close versus join, wrong receiver, partial manifest, stale completion and duplicate active retry before accepting this ADR.

## Implementation note — 2026-12-26

Phase 002 delivers approval of one receiver and gates `transfer_complete` behind a rule that only a test can open ([integration guide](../Phase002/integration.md)). A sender's later sign-in already unlocks a locked share. Code retirement, manual closure and the count of failed comparisons are Phase 003 work. This note does not change the status above.
