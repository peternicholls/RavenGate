# RavenGate — Sprint Plan

**Version:** 1.0.0
**Created:** 2026-12-21
**Sprint Length:** 2 weeks (Sprint 1: 6 weeks for single-owner foundation work)
**Total Sprints:** 13
**Estimated Timeline:** 30 weeks (~7 months) with the current single-owner Sprint 1 estimate

---

## Overview

This plan decomposes the RavenGate PRD into 13 sprints across 8 phases. Each sprint has clear goals, deliverables, and acceptance criteria. Sprints are sequential with defined dependencies — later sprints build on earlier sprint outputs. The project owner covers delivery, product, engineering, security and identity responsibilities, working sequentially; role labels below describe responsibility areas, not separate staffing or approval requirements.

```
Phase 001 ──► Sprint 1 (Foundation)
Phase 002 ──► Sprints 2-3 (Signaling Control Plane)
Phase 003 ──► Sprints 4-5 (Trust Gates)
Phase 004 ──► Sprints 6-7 (Data Plane MVP)
Phase 005 ──► Sprints 8-9 (Resumability)
            ──► ◆ v1.0 Release Gate  ◄── v1.0 ships here (no E2EE required)
Phase 006 ──► Sprints 10-11 (E2EE Security)          ┐
Phase 007 ──► Sprint 12 (UX & Diagnostics)           ├ all target v1.5
Phase 008 ──► Sprint 13 (Release Readiness)          ┘
```

**v1.0 is a valid production release on the PRD's terms (DTLS transport encryption + whole-file SHA-256 + SAS).** Sprints 10–13 are post-v1.0 hardening and packaging. Sprint 12 also carries four Phase 007 deliverables that were pulled forward to the v1.0 gate — see [v1.0 Release Gate](#v10-release-gate-between-sprint-9-and-sprint-10).

---

## Sprint 1 — Foundation & Architecture (Phase 001)

**Duration:** 6 weeks (single-owner estimate)
**Status (2026-12-22):** The previously frozen Phase 001 package was accepted for **local Phase 002 development** under the amended criteria in `specs/001-plan-foundation/contracts/evidence.md`. This corrected candidate awaits a fresh owner decision. Full deployment, production and release acceptance remains open; the evidence package records carry-forwards and their clearing gates. Constitution 1.3.0 is current.
**Goal:** Establish shared understanding, architecture decisions, and development environment.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S1-D1 | Requirements decomposition | 195 requirement IDs traced through 195 obligations; owner review and structural validation recorded in `Devdocs/Sprint01/evidence/trace.md` |
| S1-D2 | Constitution and amendments | Constitution 1.3.0 pinned; C01–C03 adoption and evidence limits recorded in `Devdocs/Sprint01/baseline.md` |
| S1-D3 | Architecture Decision Records and dispositions | Eleven ADRs plus the owner-recorded identity-provider deferral; issuer selection is due before Phase 003 OIDC work |
| S1-D4 | Threat model | Eleven threats and ten controls recorded; runtime security checks remain at their implementation gates |
| S1-D5 | Development environment | SvelteKit and Laravel shells, local test harnesses and Mac Studio CI rehearsal; no hosted CI or deployment is claimed |
| S1-D6 | Risk register | Thirteen ranked risks, ten prioritised, with triggers, owners, mitigations and contingencies |

> **Phase 001 gate.** The owner accepted the same-revision package for local Phase 002 development. This is not deployment or release acceptance. Retain the study, host, identity, recovery and runtime security carry-forwards in `Devdocs/Sprint01/evidence/exit.md`; each must clear at its recorded gate. Any correction to the reviewed inputs requires a refreshed freeze and owner decision.

### Key Tasks

- [x] Record ADRs and bounded dispositions for major cross-cutting decisions; select the OIDC issuer before Phase 003
- [x] Measure the local Docker transport profile; qualify the selected deployment host before deployment
- [x] Record the OIDC provider deferral and its Phase 003 clearing gate
- [x] Establish phase acceptance and evidence rules
- [x] Set up local development environment (SvelteKit, Laravel, testing)
- [x] Create threat model and control matrix; retain runtime checks for their implementation gates
- [x] Build and rank the full risk register

### Exit Criteria

- Every PRD requirement mapped to at least one sprint
- Top architectural unknowns have explicit decision or spike plan
- Security and abuse-control risks documented with mitigations
- Owner records the v1 vs v1.5 boundary decision

### Dependencies

- None (starting point)

---

## Sprint 2 — Signaling Transport Foundation (Phase 002a)

**Duration:** 2 weeks
**Goal:** Implement signaling control plane with SSE and long-poll transports.
**Status (2026-12-26):** Sprints 2 and 3 are accepted for **local development only** and merged in [PR #6](https://github.com/peternicholls/RavenGate/pull/6). See the [review](Phase002/reviews.md). Ticks below mark key tasks built and tested locally. Exit criteria that depend on a production host or Phase 003 remain open.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S2-D1 | Laravel signaling endpoints | All message types from PRD §4.3 implemented |
| S2-D2 | SSE stream implementation | Lifetime cap (25-55s), Last-Event-ID reconnect, one-stream-per-user/share |
| S2-D3 | Long-poll fallback | Identical message contract to SSE |
| S2-D4 | Message envelope validator | Canonical JSON envelope enforced; oversized rejected with 413 |
| S2-D5 | Payload size limits | Complete JSON envelope ≤ 8 KiB in UTF-8; each ICE object ≤ 512 bytes; at most 20 ICE candidates per batch |

### Key Tasks

- [x] Implement SSE stream with server-enforced lifetime cap
- [x] Implement `replaced` event for stream replacement
- [x] Implement long-poll endpoint with message parity
- [x] Add envelope validator (type, version, msg_id, timestamp, share_id, payload)
- [x] Enforce payload size limits (HTTP 413 on exceed)
- [x] Add structured logging for stream churn, reconnect rates
- [x] Document PHP worker budgeting

### Exit Criteria

- Sender and receiver can exchange all signaling message types through either transport
- SSE lifecycle constraints enforced and observable
- Oversized/invalid payloads consistently rejected
- Long-poll fallback works transparently

### Dependencies

- Sprint 1 (architecture decisions, development environment)

---

## Sprint 3 — Signaling Security & Controls (Phase 002b)

**Duration:** 2 weeks
**Goal:** Add rate limiting, replay protection, and operational controls to signaling.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S3-D1 | Rate limiting | 60 msg/min/session, 200 ICE/session, 3 concurrent sessions/user |
| S3-D2 | Replay protection | `msg_id` deduplication + `version` rejection; no ordering guarantee from the envelope |
| S3-D3 | Join attempt throttling | 5 attempts/share-code/IP/hour, exponential backoff |
| S3-D4 | Brute-force lockout | 20 failed joins across IPs within 1 hour locks share |
| S3-D5 | Observability dashboard | Stream churn, reconnect rates, failure metrics |

### Key Tasks

- [x] Implement API-level rate limiting for join and signaling endpoints
- [x] Add replay and ordering guards
- [x] Implement join-attempt throttling with exponential backoff
- [x] Add share lock on brute-force detection
- [x] Create observability dashboard for signaling health (delivered as the `signal:health` command by owner decision; a browser dashboard is wanted later)
- [x] Write runbook for PHP worker budgeting and stream lifecycle

### Exit Criteria

- All rate limits from PRD §10 enforced
- Replay attacks blocked
- Brute-force protection working
- Operational metrics visible

### Dependencies

- Sprint 2 (signaling transport)

---

## Sprint 4 — Identity & Authentication (Phase 003a)

**Beta checkpoint · 26 December 2026.** Sprints 4–9 are implemented for local trials. Checked items below indicate local work. They do not certify a production host or third-party sign-in. The [beta record](Beta/README.md), [coverage map](Beta/coverage.md) and [remaining gates](#v10-release-gate-between-sprint-9-and-sprint-10) qualify these results. The managed issuer uses a deployable template. Local verification uses test accounts and a private inbox.

**Duration:** 2 weeks
**Goal:** Implement OIDC authentication and identity claim ingestion.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S4-D1 | OIDC integration | Both sender and receiver authenticate via OIDC |
| S4-D2 | Identity claim ingestion | Verified claims stored and available for approval |
| S4-D3 | Auth enforcement | Unauthenticated users cannot create or join shares |
| S4-D4 | Role-based authorization | Share ownership and participant role checks |

### Key Tasks

- [x] Implement OIDC login flow
- [x] Ingest and validate identity claims from provider
- [x] Enforce authenticated-only share operations
- [x] Bind authorization to share ownership and role
- [x] Add audit logging for auth events
- [x] Test with OIDC provider test harness

### Exit Criteria

- Unauthenticated users blocked from all share operations
- Identity claims correctly ingested and displayed
- Authorization checks enforced at API level

### Dependencies

- Sprint 1 (OIDC provider decision)
- Sprint 2-3 (signaling infrastructure)

---

## Sprint 5 — Approval Gate & Share Lifecycle (Phase 003b)

**Duration:** 2 weeks
**Goal:** Implement share lifecycle, approval workflow, and SAS verification.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S5-D1 | Share creation workflow | Share codes generated, expiry enforced (24h) |
| S5-D2 | Join request flow | Receiver join appears to sender for approval |
| S5-D3 | Approval/rejection lifecycle | States: created, pending, approved, rejected, expired, closed. For single-transfer shares, validate the approved receiver’s manifest completion and invalidate the code idempotently. |
| S5-D4 | SAS generation & display | Deterministic SAS from DTLS fingerprints; both sides display |
| S5-D5 | SAS confirmation gate | Bilateral confirmation required before transfer |
| S5-D6 | SAS failure handling | End each failed attempt, lock after three distinct failed comparisons, require sender unlock or regeneration |
| S5-D7 | WebRTC setup for SAS | After sender approval, exchange SDP and ICE, establish DTLS, and make the fingerprints available to both peers. File transfer remains gated on bilateral SAS confirmation. |

### Key Tasks

- [x] Build sender create-share workflow
- [x] Implement receiver join-request flow
- [x] Surface receiver identity to sender for allow/deny
- [x] Implement lifecycle state machine
- [x] Establish the approved WebRTC connection with STUN only and expose its DTLS fingerprints to the SAS flow
- [x] Implement SAS derivation (SHA-256 of DTLS fingerprints, base32)
- [x] Add SAS confirmation UI to both peers
- [x] Block data-plane start without SAS confirmation
- [x] Add SAS failure logging and share locking
- [x] Enforce share limits (10 active, 50/hour)

### Exit Criteria

- Sender approval mandatory and correctly gates progression
- SAS mismatch or non-confirmation prevents transfer
- Lifecycle transitions deterministic and recoverable
- All abuse controls from PRD §10 enforced

### Dependencies

- Sprint 4 (authentication)

---

## Sprint 6 — WebRTC Connection & Manifest (Phase 004a)

**Duration:** 2 weeks
**Goal:** Establish direct WebRTC connection and implement manifest exchange.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S6-D1 | ICE/STUN integration | Reuse and verify Sprint 5 connection setup with STUN only and `iceTransportPolicy: "all"` |
| S6-D2 | Transfer connection integration | Reuse the approved and SAS-confirmed connection from Sprint 5 |
| S6-D3 | Data channel setup | `label: "transfer"`, `ordered: true`, `protocol: "p2p-transfer-v1"` |
| S6-D4 | Manifest exchange | `transfer_manifest` → `manifest_ack`/`manifest_reject` |
| S6-D5 | Connection diagnostics | ICE failure produces clear user-facing diagnostic |

### Key Tasks

- [x] Verify Sprint 5 SDP/ICE/DTLS setup and STUN-only policy in the manifest flow
- [x] Set up data channel with correct configuration
- [x] Implement manifest JSON format (file_id, name, size, sha256, chunk_count, chunk_size)
- [x] Add manifest validation and rejection handling
- [x] Implement connection state monitoring
- [x] Create ICE failure diagnostic UX

### Exit Criteria

- Direct P2P connection established without relay
- Manifest exchange completes successfully
- ICE failure path produces actionable diagnostics
- No TURN fallback exists

### Dependencies

- Sprint 5 (trust gates passed, SAS confirmed)

---

## Sprint 7 — Chunk Transfer Protocol (Phase 004b)

**Duration:** 2 weeks
**Goal:** Implement chunk transfer with flow control, ACK/NACK, and integrity verification.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S7-D1 | Frame encoder/decoder | 32-byte common header, chunk extension (68 bytes total), and Appendix B.2 control frames including manifest rejection and per-file hash mismatch |
| S7-D2 | Sliding window flow control | Default 32 chunks, +2/RTT on clean ACK, halve on NACK |
| S7-D3 | Chunk ACK with sparse ranges | `{ received: [[start, end], ...] }`, max 4KB |
| S7-D4 | Retransmission logic | NACK/gap detection triggers retransmit |
| S7-D5 | Keepalive ping/pong | 15-second interval |
| S7-D6 | SHA-256 verification | Receiver reports verification or mismatch per file and signals completion only after the whole manifest verifies |
| S7-D7 | Multi-file support | Per-file progress tracking |

### Key Tasks

- [x] Implement binary frame format per PRD Appendix B.2
- [x] Build sliding window (4-256 range)
- [x] Implement ACK/NACK with sparse range encoding
- [x] Add retransmission on gap detection
- [x] Implement ping/pong keepalive
- [x] Add SHA-256 computation in Web Worker
- [x] Implement transfer completion verification
- [x] Add multi-file progress tracking
- [ ] Tune chunk sizing for multi-GB files
- [ ] **Spike:** validate 4 MiB data-channel messages against browser SCTP max-message-size limits (Chrome's default is far below 4 MiB); confirm the 32 × 4 MiB in-flight memory budget before treating the 4 MiB + 68-byte frame ceiling as settled

### Exit Criteria

- End-to-end transfer succeeds over direct P2P path
- Flow control prevents buffer overflow
- Retransmission recovers from packet loss
- Hash mismatch detected and surfaced safely
- Protocol state machine reaches deterministic terminal states

### Dependencies

- Sprint 6 (WebRTC connection, manifest exchange)

---

## Sprint 8 — Resume Metadata & State Persistence (Phase 005a)

**Duration:** 2 weeks
**Goal:** Implement client-side persistence for resume-after-refresh.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S8-D1 | IndexedDB schema | Manifest, chunk range map, per-file SHA-256 |
| S8-D2 | State persistence | SHARE_CREATED, WAITING_REQUEST, TRANSFERRING, COMPLETE survive refresh |
| S8-D3 | File System Access API integration | Commit partial output before recording resumable ranges and retain the matching output identity |
| S8-D4 | Graceful degradation | Session-only resume when IndexedDB unavailable; user informed |
| S8-D5 | Storage quota check | Warn if quota < 110% of manifest total |

### Key Tasks

- [x] Design IndexedDB schema for resume metadata
- [x] Implement manifest persistence
- [x] Implement sparse chunk range map persistence
- [x] Integrate File System Access API for file bytes
- [x] Add degradation path for unavailable storage
- [x] Implement `navigator.storage.estimate()` quota check
- [x] Add user warnings for storage constraints
- [x] Test refresh before and after the durable range checkpoint and test recovery with a missing or untrusted partial output (FR-RESUME-016)

### Exit Criteria

- Refresh recovery skips only validated durable ranges and retransmits unconfirmed ranges at their original offsets
- Storage-constrained scenarios fail gracefully
- User informed of degradation

### Dependencies

- Sprint 7 (transfer protocol)

---

## Sprint 9 — Reconnect & Recovery (Phase 005b)

**Duration:** 2 weeks
**Goal:** Implement reconnect sub-machine and reliability hardening.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S9-D1 | Reconnect state machine | RECONNECTING → ICE restart → RESYNC → TRANSFERRING |
| S9-D2 | Resume offer/accept frames | `resume_offer` (0x09), `resume_accept` (0x0A) |
| S9-D3 | Bounded retry policy | 3 attempts max, 30s total timeout |
| S9-D4 | Resume map reconciliation | Use the receiver’s reconciled resume map, validated against the committed output after refresh |
| S9-D5 | Reliability metrics | Reconnect/recovery telemetry, resume latency |

### Key Tasks

- [x] Implement reconnect sub-machine from PRD Appendix A.3
- [x] Add `resume_offer` and `resume_accept` frame types
- [ ] Implement ICE restart negotiation
- [ ] Add bounded retry with exponential backoff
- [x] Reconcile the receiver’s committed ranges after refresh and re-establish trust gates before resuming file bytes (FR-RESUME-013..016)
- [x] Emit reconnect/recovery metrics
- [x] Track resume latency and duplicate chunk incidence
- [x] Test under network disruption scenarios

### Exit Criteria

- Recovery deterministic across refresh, disconnect, suspension
- No duplicate write corruption
- Reliability metrics available for tuning

The beta uses a fresh peer connection and ICE negotiation after loss, with new fingerprints, bilateral confirmation and an authenticated range exchange. Its recovery deadline covers automated network work. Waiting for a person to confirm a code, reselect a source or grant folder access is separate. The difference from an in-place ICE restart and the remaining timing and device evidence are recorded in [coverage](Beta/coverage.md).

### Dependencies

- Sprint 8 (state persistence)

---

## v1.0 Release Gate (between Sprint 9 and Sprint 10)

**Local beta only.** The [test package](Beta/packaging.md) has no public version, deployment or production acceptance. Real email, Apple and Google accounts, target host, physical networks, native folder access, operational privacy and a release decision remain separate. The next-stage specifications cover [006](../specs/006-application-encryption/spec.md), [007](../specs/007-media-experience/spec.md) and [008](../specs/008-addon-handover/spec.md).

- [ ] [#8](https://github.com/peternicholls/RavenGate/issues/8) Complete the [public policy backlog](Beta/public-policy-backlog.md) for the website, registration and file sharing. Check existing trials immediately and record readiness before each affected activity.

**Position:** Checkpoint after Sprint 9. It is not a sprint and does not extend the 13-sprint schedule.

**Purpose:** PRD §14 states that **v1 is a valid production release** without app-layer E2EE. Sprints 1–9 deliver that scope. Sprints 10–13 are post-v1.0 hardening and packaging work targeting **v1.5**. Without an explicit gate here, v1.5 work becomes an undocumented prerequisite for shipping v1.

### v1.0 scope (PRD §14 staging summary)

| Capability | v1.0 | Source sprint |
|------------|------|---------------|
| WebRTC direct transfer + OIDC + approval + SAS | ✅ | 4–7 |
| Whole-file SHA-256 integrity | ✅ | 7 |
| Resume within session | ✅ | 8–9 |
| Resume across refresh (IndexedDB + FSAPI) | Required by tier per PRD §8.2 | 8–9 |
| Tailnet Mode UI + pre-flight | ✅ | gate (VG-4) |
| App-layer E2EE | ❌ — v1.5 | 10–11 |
| Companion agent / Tailnet Direct | ❌ | deferred |

### Gate deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| VG-1 | ICE failure UX and network test *(pulled forward from S12-D1 and S12-D2)* | Plain-language diagnostic with working “Test your network”, “Try again”, and “What can I do?” actions. The network test opens `/test-network` and reports ICE and STUN diagnostics per PRD §11.1. |
| VG-2 | No-TURN policy disclosure *(pulled forward from S12-D3)* | One-line disclosure on the share creation page per PRD §11.3 |
| VG-3 | Browser support gating *(pulled forward from S12-D8, S12-D9)* | Chrome/Edge full, Firefox partial, Safari best-effort; Safari limitations surfaced BEFORE transfer begins |
| VG-4 | Tailnet Mode UI + pre-flight (FR-TAILNET-001..004) | Opt-in and off by default; mandatory §6.2 DERP disclosure shown to both parties; no guaranteed-direct claim |
| VG-5 | v1.0 release verification | Constitution compliance checklist passed; owner security check complete; known-limit documentation published |

### Exit criteria

- Every v1.0 scope row above is delivered or formally deferred in the owner decision.
- `/Devdocs/checklists/requirements.md` passes for the v1.0 feature set (CHK019–CHK025 are v1.5-only and are skipped).
- Trust gates, resumability, and failure UX are validated end-to-end on the production-recommended browser tier.

> **Why VG-1..VG-4 are pulled forward.** They are Phase 007 / Sprint 12 deliverables, but v1 cannot ship without them: PRD §11.1–§11.3 network test, failure UX, and disclosure are v1 commitments, and PRD §6.4 marks Tailnet Mode UI as included in v1. Sprint 12 retains the remaining UX work (throttle slider, per-file progress, ETA display, transfer log, battery toggle) and verifies VG-1..VG-4 rather than rebuilding them.

---

## Sprint 10 — E2EE Key Agreement (Phase 006a)

**Duration:** 2 weeks
**Goal:** Implement ECDH key agreement and HKDF key derivation for v1.5 E2EE.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S10-D1 | ECDH P-256 key generation | Both peers generate ephemeral keys via WebCrypto |
| S10-D2 | Public key exchange | Over data channel after SAS confirmation |
| S10-D3 | HKDF-SHA-256 derivation | `info = "p2pt-e2ee-v1" ‖ share_id ‖ fp_sender ‖ fp_receiver` |
| S10-D4 | SAS gating | ECDH exchange blocked until SAS confirmed |
| S10-D5 | Key lifecycle | Ephemeral per session; secure cleanup |

### Key Tasks

- [ ] Implement ECDH P-256 key generation
- [ ] Exchange public keys over data channel (post-SAS)
- [ ] Derive shared secret via `crypto.subtle.deriveBits`
- [ ] Implement HKDF-SHA-256 key derivation
- [ ] Bind key to DTLS fingerprints
- [ ] Enforce SAS-before-ECDH ordering
- [ ] Add key lifecycle cleanup
- [ ] Verify server never sees keys

### Exit Criteria

- Key agreement succeeds across supported browsers
- Keys derived correctly and bound to session
- No key material exposed in logs or signaling

### Dependencies

- Sprint 9 (stable transfer baseline)
- Sprint 5 (SAS infrastructure)

---

## Sprint 11 — E2EE Chunk Encryption (Phase 006b)

**Duration:** 2 weeks
**Goal:** Implement per-chunk AES-256-GCM encryption with AAD and nonce derivation.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S11-D1 | AES-256-GCM encryption | Per-chunk; AAD covers bytes 0-51 |
| S11-D2 | Nonce derivation | HMAC-SHA-256(session_salt, domain_sep ‖ file_id_be64 ‖ chunk_index_be64), 96-bit truncation |
| S11-D3 | Session salt | 128 bits, crypto.getRandomValues, regenerated per session |
| S11-D4 | AAD validation | Decryption fails and chunk discarded if tag invalid |
| S11-D5 | Nonce uniqueness tests | Prove no two chunks share nonce |
| S11-D6 | Tamper detection | Integration test: tampered chunk_index rejected |

### Key Tasks

- [ ] Implement AES-256-GCM encryption/decryption
- [ ] Build AAD from frame header bytes 0-51
- [ ] Implement nonce derivation per PRD Appendix C
- [ ] Generate and manage session salt
- [ ] Add fail-closed behavior on tag verification failure
- [ ] Write nonce uniqueness unit tests
- [ ] Write tamper detection integration tests
- [ ] Verify CRC-32C covered by AAD in E2EE mode

### Exit Criteria

- Encrypted transfer succeeds and decrypts correctly
- Tampered payloads/headers rejected deterministically
- Nonce uniqueness properties hold
- No cryptographic material in logs

### Dependencies

- Sprint 10 (key agreement)

---

## Sprint 12 — UX, Diagnostics & Browser Support (Phase 007)

**Duration:** 2 weeks
**Target:** v1.5 — post-v1.0. S12-D1, S12-D2, S12-D3, S12-D8, and S12-D9 are delivered at the v1.0 release gate; this sprint verifies them and builds the remainder.

**Goal:** Deliver production-grade UX, pre-flight diagnostics, and browser compatibility.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S12-D1 | `/test-network` page *(v1.0 gate — verify)* | ICE candidate gathering, STUN reachability report |
| S12-D2 | ICE failure UX *(v1.0 gate — verify)* | Plain-language diagnostic; no relay fallback offered |
| S12-D3 | No-TURN disclosure *(v1.0 gate — verify)* | On share creation page |
| S12-D4 | Throttle slider | 10/25/50/100 Mbps or unlimited |
| S12-D5 | Per-file progress | Individual progress bars in multi-file transfers |
| S12-D6 | ETA display | Rolling 30-second average throughput |
| S12-D7 | Transfer log | Downloadable JSON event log |
| S12-D8 | Browser support gating *(v1.0 gate — verify)* | Chrome/Edge full, Firefox partial, Safari best-effort |
| S12-D9 | Safari warnings *(v1.0 gate — verify)* | Surfaced BEFORE transfer begins |

### Key Tasks

- [ ] Verify the v1.0 failure actions, `/test-network` diagnostic page, and no-TURN disclosure
- [ ] Build throttle slider (window-size + inter-chunk delay)
- [ ] Add per-file progress bars
- [ ] Implement ETA calculation (rolling 30s average)
- [ ] Add downloadable transfer log (JSON)
- [ ] Reverify browser support gating and Safari-specific pre-transfer warnings
- [ ] Add battery-aware pause toggle (best-effort)
- [ ] Ensure SHA-256 in Web Worker with requestIdleCallback

### Exit Criteria

- Users understand why transfer failed and what to do next
- Browser gating consistent with policy
- Pre-flight diagnostics reduce avoidable failures
- UX meets accessibility and clarity standards

### Dependencies

- Sprint 11 (feature-complete transfer stack)

---

## Sprint 13 — SvelteKit Add-on & Release Readiness (Phase 008)

**Duration:** 2 weeks
**Target:** v1.5 — this sprint closes the v1.5 release, not v1.0. v1.0 ships at the release gate after Sprint 9.
**Goal:** Package SvelteKit add-on, finalize release readiness, and operational handover.

### Deliverables

| ID | Deliverable | Acceptance Criteria |
|----|-------------|---------------------|
| S13-D1 | SvelteKit package structure | Stores, components, server handler per PRD §13.1 |
| S13-D2 | Server-side signaling integration | `+server.ts` with SSE + long-poll support |
| S13-D3 | No tracking parameters | Clean URLs everywhere; no utm_source, oai_citation |
| S13-D4 | Release checklist | Security, performance, reliability gates passed |
| S13-D5 | Runbooks | Transfer failure triage, signaling diagnostics |
| S13-D6 | SLA/SLO measures | Signaling availability, transfer success rates |
| S13-D7 | Alerting thresholds | Configured and tested |
| S13-D8 | Open questions resolved | PRD §14 items closed or deferred in the owner decision |

### Key Tasks

- [ ] Finalize `@p2ptransfer/sveltekit` package structure
- [ ] Implement Svelte stores (transfer, signaling)
- [ ] Build components (ShareCreate, ShareJoin, TransferProgress, SASConfirm, NetworkTest)
- [ ] Implement server-side signaling handler
- [ ] Validate no tracking parameters in any URLs
- [ ] Execute release checklist
- [ ] Write operational runbooks
- [ ] Define SLA/SLO measures
- [ ] Set up alerting
- [ ] Resolve or defer open questions from PRD §14
- [ ] Build post-launch roadmap backlog

### Exit Criteria

- Add-on integrates cleanly into target SvelteKit applications
- Launch checklist passes
- Handover artifacts enable on-call operation
- All launch-critical capabilities delivered or formally deferred

### Dependencies

- Sprint 12 (UX complete)
- All previous sprints (feature-complete)

---

## Sprint Dependency Graph

```
Sprint 1 (Foundation)
    │
    ├──► Sprint 2 (Signaling Transport)
    │       │
    │       ▼
    │   Sprint 3 (Signaling Security)
    │       │
    │       ▼
    │   Sprint 4 (Identity & Auth)
    │       │
    │       ▼
    │   Sprint 5 (Approval & SAS)
    │       │
    │       ▼
    │   Sprint 6 (WebRTC Connection)
    │       │
    │       ▼
    │   Sprint 7 (Chunk Transfer)
    │       │
    │       ▼
    │   Sprint 8 (Resume Persistence)
    │       │
    │       ▼
    │   Sprint 9 (Reconnect & Recovery)
    │       │
    │       ▼
    │   ◆ v1.0 RELEASE GATE ──────────────► v1.0 ships
    │       │
    │       ▼
    │   Sprint 10 (E2EE Key Agreement)
    │       │
    │       ▼
    │   Sprint 11 (E2EE Encryption)
    │       │
    │       ▼
    │   Sprint 12 (UX & Diagnostics)
    │       │
    │       ▼
    └──► Sprint 13 (Release Readiness)
```

**Note:** Sprints are strictly sequential due to deep dependencies. Work is carried out sequentially by the owner; task boundaries identify separable files and prerequisites.

---

## Milestone Summary

| Milestone | Sprints | Version | Key Outcome |
|-----------|---------|---------|-------------|
| M0 — Foundation | 1 | — | Architecture, threat model, dev environment |
| M1 — Signaling Ready | 2-3 | — | Control plane operational |
| M2 — Trust Gates | 4-5 | — | OIDC + Approval + SAS working |
| M3 — Transfer MVP | 6-7 | v1.0-rc | Direct P2P transfer with integrity |
| M4 — Resumability | 8-9 | v1.0-rc | Resume across refresh |
| **M4.5 — v1.0 Release Gate** | gate | **v1.0** | **Shippable production release without E2EE** |
| M5 — E2EE Hardening | 10-11 | v1.5 | App-layer encryption |
| M6 — Production UX | 12 | v1.5 | Remaining diagnostics and UX knobs |
| M7 — Release | 13 | v1.5 | Launch-ready with E2EE |

---

## Risk Register (Top 5)

| Risk | Likelihood | Impact | Mitigation | Owner |
|------|------------|--------|------------|-------|
| NAT edge cases reduce direct connection rate | High | High | Pre-flight diagnostics; Tailnet Mode guidance; clear failure UX | Backend |
| Browser-specific storage eviction breaks resume | Medium | High | Graceful degradation; session-only fallback; user warnings | Frontend |
| PHP worker starvation under SSE load | Medium | High | Stream lifetime cap; long-poll fallback; worker budgeting | Backend |
| Nonce/AAD bugs cause crypto weakness | Low | Critical | Extensive unit tests; tamper detection; owner security check | Project owner (security responsibility) |
| Safari limitations surprise users | High | Medium | Pre-transfer warnings; documented in help center | Frontend |

---

## Definition of Done (Per Sprint)

1. All deliverables for the sprint are complete and checked by the owner
2. Code passes linting, type checking, and tests
3. Constitution compliance verified (see `/Devdocs/checklists/requirements.md`)
4. Documentation updated (README, ADRs, runbooks as applicable)
5. Owner security check completed for security-sensitive changes
6. Sprint retrospective completed; lessons captured

---

## Owner Checkpoints

| Checkpoint | Frequency | Duration | Purpose |
|---|---|---:|---|
| Sprint planning | Start of each sprint | 2h | Set the goal, order tasks and estimate effort |
| Progress check | Weekly | 30m | Compare remaining work with available hours and record blockers |
| Sprint demonstration | End of each sprint | 1h | Check deliverables against acceptance criteria and record gaps |
| Retrospective | End of each sprint | 1h | Record improvements for the next sprint |
| Security check | As needed | 1h | Check security-sensitive changes against the recorded controls |

---

## Notes

- Sprint numbers (S1-S13) map to phases (001-008) as shown in the dependency graph
- Each sprint assumes 2 weeks of focused work by the owner; schedule is reforecast against available hours
- Timeline estimates may shift based on owner capacity and discovered complexity
- The critical path runs through Sprints 1→2→3→4→5→6→7→8→9→10→11→12→13
- The v1.0 release gate sits between Sprint 9 and Sprint 10 and is **not** on the v1.5 critical path — v1.0 can be cut at the gate without waiting for Sprints 10–13
- Work is performed sequentially by the owner; task markers identify separable work rather than concurrent staffing
