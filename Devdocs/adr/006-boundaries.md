# ADR 006 — Authority, trust and failure boundaries

Status: **Proposed architecture; runtime evidence pending.**  
Owner: Project owner · Evidence basis: F4 tabletop, Constitution 1.2.0 and PRD §§3–4.4/Appendix A.

## Boundary map

```text
Sender browser        Receiver browser          OIDC issuer
     |                       |                       |
     | identity/session      | identity/session      |
     +-----------+-----------+-----------------------+
                 v
       Laravel control plane + relational state
       - authz and share lifecycle
       - approval / minimal audit
       - SSE or long-poll signalling only
       - no file bytes or decryption keys
          |                         |
          +--- SDP/ICE signalling --+
          |                         |
          +==== direct WebRTC DTLS/data channel ====>
                 file bytes and peer hash checks
```

## Authority by decision

| Decision or data | Authority | Required checks |
|---|---|---|
| Authentication identity | OIDC issuer, verified by control plane | Issuer/subject and session validity; never trust display name or client-only claims. |
| Share ownership, expiry, pending/approved receiver, terminal state | Control plane database | Owner/participant role, current state/version, expiry and transaction before change. |
| SAS comparison | Both peers independently compare the displayed value; server holds only confirmation/failure events | No data-plane start before bilateral confirmation. Mismatch ends the attempt; silence blocks and times out without counting. |
| File bytes and per-file SHA-256 check | Browsers | Direct peer connection only; receiver verifies whole file. The server does not observe content. |
| Manifest completion | Approved receiver attestation, accepted by control plane | Active transfer, correct receiver/share, all accepted files verified; atomic one-time close. This is not independent server proof. |
| Resume metadata/ranges | Receiver browser, reconciled over signalling | Durable validated ranges only; refresh re-runs OIDC and SAS gates before bytes resume. |

## Failure sequences

- **Approval denial:** wrong actor, stale request or terminal share → reject with no transition; log only a redacted event.
- **SAS mismatch:** atomically count one distinct attempt and terminate it. The third distinct mismatch locks the active share. Retry requires fresh authentication, sender approval and bilateral SAS.
- **Timeout/silence:** block progression, terminate the attempt on timeout, do not increment mismatch count.
- **Completion race:** reject stale/incomplete/wrong-actor reports. A valid active manifest attestation closes the share once; duplicate delivery is a no-op.
- **Expiry/close race:** a terminal transition cannot be reversed by approval, unlock, reconnect or retry.
- **Data-plane failure:** fail closed and report actionable status. No relay or server file storage is introduced.

## Synthetic principal contract for S2–3

Until verified OIDC integration in S4, isolated tests may inject only a test principal with `issuer`, `subject`, `session_expiry`, authorized `share_id` membership and participant role. Reject missing, expired or cross-share principals before any state transition. Fixture binding is disabled outside isolated tests, and startup fails if production mode enables a fixture.

## Validation still required

T009–T015 provide host, connectivity, usability, browser-limit, recovery and lifecycle evidence. Later implementation must test transaction races and access denials; this ADR is not runtime acceptance.

## Implementation note — 2026-12-26

Phase 002 implements the principal boundary, with test principals limited to test environments ([contract](../../specs/002-signaling-control-plane/contracts/principal.md)). The service also [steps back](../../specs/002-signaling-control-plane/data-model.md#stepping-back) once browsers connect directly. Real sign-in is Phase 003. This note does not change the status above.
