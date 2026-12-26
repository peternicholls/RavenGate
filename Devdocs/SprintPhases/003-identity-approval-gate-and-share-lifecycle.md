# Phase 003 — Identity, Approval Gate, and Share Lifecycle

## Objective

Implement trust gates up to transfer eligibility: OIDC authentication, explicit sender approval, and SAS confirmation workflow readiness.

## Scope

- OIDC-based authentication for sender and receiver.
- Share code creation, join flow, and approval/rejection lifecycle.
- SAS display/confirmation flow binding to active share session.
- Session-state transitions and policy guardrails before byte transfer begins.

## In-Scope Workstreams

1. **Identity and authorization integration**
   - Implement OIDC login and verified identity claims ingestion.
   - Enforce authenticated-only share creation and join requests.
   - Bind authorization checks to share ownership and participant role.
2. **Share lifecycle and approval gate**
   - Build sender create-share workflow and receiver join-request flow.
   - Surface receiver identity to sender for explicit allow/deny action.
   - Implement lifecycle states: created, pending approval, approved, rejected, expired.
3. **SAS trust checkpoint**
   - After sender approval, establish the peer connection with SDP, ICE/STUN, and DTLS so both peers can obtain the fingerprints for SAS.
   - Implement deterministic SAS generation and display pipeline.
   - Require bilateral SAS confirmation before transfer state can progress.
   - Block manifest exchange and file transfer when SAS confirmation is missing or mismatched.
   - Present approval and SAS confirmation as one continuous "Connect" step, as decided by the owner on 2026-12-23. It should feel like signing in with a two-factor code:
     1. The sender sees who wants to join, and approves them.
     2. The same panel shows "Connecting…" and then the short code. The receiver's panel does the same, without a page change.
     3. Both people compare the code by email, and each confirms that it matches. The owner chose email for this stage on 2026-12-23, using trusted addresses that have been confirmed.
   - People must send that email themselves, from their own accounts. **RavenGate must not send the short code**: the comparison checks that RavenGate has not been tampered with, so the code cannot travel through it.
   - Decide in this phase how an address is confirmed, such as by the identity provider's verified email claim.
   - Allow for slow email. Until both people confirm, the share keeps using two connection places, so measure how long this takes and plan capacity for it.
   - Keep the two checks separate underneath. Send no setup messages before approval, because they reveal network addresses. The SAS cannot exist until the fingerprints have been exchanged.
   - Name the join code and the short code differently on screen, so that people do not confuse them.
4. **Abuse and audit controls**
   - Apply join-attempt and SAS-confirmation throttles from PRD limits.
   - Add event audit logs for approval, rejection, and confirmation actions.
   - Add protective messaging for suspicious or repeated invalid attempts.

## Out of Scope

- Full chunk transfer protocol implementation.
- App-layer encryption payload wrapping.

## Deliverables

- End-to-end authenticated share flow through approval and SAS gate completion.
- Policy engine for share expiration, invalid-state rejection, and idempotent single-transfer closure on the approved receiver’s manifest completion.
- Audit trail and rate-limit enforcement for trust-gate interactions.

## Dependencies

- The signaling service from Phase 002: read its [integration guide](../Phase002/integration.md).
- Phase 002 signaling transport and envelope enforcement.
- Identity provider configuration and claim mapping.

## Exit / Acceptance Criteria

- Unauthenticated users cannot create or join shares.
- Sender approval is mandatory and correctly gates progression.
- SAS mismatch or non-confirmation prevents transfer initialization.
- Approval and SAS confirmation appear as one continuous step, and neither can be skipped.
- Lifecycle transitions are deterministic and recoverable after reconnect.

## Primary Risks

- Identity claim mismatches across providers.
- UX friction in SAS verification reducing successful completions.
- State desynchronization between peers during reconnect/replacement events.

## Definition of Done

- Trust-gate sequence is enforceable end-to-end in integration scenarios.
- Rejection and expiry paths are explicit, test-covered, and user-visible.
- Phase 004 can consume approved-and-verified session state directly.
