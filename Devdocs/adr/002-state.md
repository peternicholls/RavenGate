# ADR 002 — Authoritative share state and lifecycle transactions

Status: **Proposed from F4 tabletop; implementation validation pending.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/evidence/F4.md`, PRD §4.4/§10/Appendix A, Constitution 1.2.0.

## Context

SSE and long-poll workers may observe concurrent approvals, SAS reports, retries, completion events and expiry. Process memory cannot be authoritative across workers. C02 separates per-file verification from a single approved receiver’s whole-manifest completion attestation.

## Decision

Use a relational, transactionally updated source of truth for share lifecycle and participants. A lifecycle command checks authenticated subject, share ownership/participant role, share state/version, expiry and event idempotency inside one transaction. It writes the state transition and a minimal audit event atomically. Event delivery is a bounded journal separate from authoritative lifecycle state.

Minimum lifecycle data:

- share ID, code hash, owner subject, state/version, created/expiry/closed times, single-transfer mode and SAS mismatch count;
- participant subject and role, request/approval status, decision time and active-transfer ID;
- per-transfer accepted manifest identity and verified-file set/attestation state, without file bytes or hashes that are not required by the approved protocol;
- bounded event IDs/cursors with share and actor scope, plus minimal audit events (event, time, share-ID hash).

Rules:

1. Expiry and closure are terminal. Approval, unlock, retry or reconnect cannot resurrect them.
2. At most one receiver is approved. A new approval invalidates any prior pending request.
3. One SAS mismatch attempt increments once despite reports from both peers or delivery retries. Silence terminates without increment. Failure three locks joins. Only authenticated sender unlock resets the count on that active share; regeneration retires the code and creates a new share at zero.
4. Per-file `transfer_verified` does not close a share. Only the approved receiver’s `transfer_complete` for the active transfer, after every accepted manifest file is represented as verified, may cause an atomic close/code invalidation. It remains an attestation, not server-observed proof.
5. Duplicate accepted completion is idempotent. Missing reports never infer success. Reject wrong actor/share, stale transfer, incomplete manifest, mismatch, expired or closed state.
6. Keep audit fields minimal and redact message bodies, IPs, credentials and file content.

## Alternatives considered

- In-process state alone: rejected because PHP workers are replaceable and concurrency is cross-worker.
- Mark success from a per-file report or timeout: rejected because it can close a multi-file share prematurely or infer success from silence.
- Trust participant-local state without server version checks: rejected because it permits stale approval/replay and resurrection races.

## Consequences and validation

This requires database transactions/locking and a durable idempotency boundary. SQLite is acceptable only for isolated tests until the deployed database/driver is confirmed. Add concurrency tests for two approvals, duplicate bilateral SAS reports, third-failure lock, unlock/expiry, close/join and duplicate completion. No production database or host choice is made here.

## Implementation note — 2026-12-26

Phase 002 implements database-backed share state for signaling, with concurrency tests ([data model](../../specs/002-signaling-control-plane/data-model.md), [evidence](../Phase002/reviews.md#evidence-for-each-requirement)). Closing shares and counting failed comparisons are Phase 003 work. This note does not change the status above.
