# Phase 0 — decisions for discovery

Desktop review at d4630c7. These are proposed ADR briefs. No host, browser, provider or usability result has been observed. Apply the [evidence contract](contracts/evidence.md) to each run.

| ADR and source | Proposed direction and rationale | Alternative and deciding evidence |
|---|---|---|
| 01 Transport · PRD §4.2, Appendix B.1, Phase 002 | SSE primary and long-poll fallback share one validator and event journal. Keep server replay cursor separate from msg_id deduplication and untrusted wall time. | Poll-only loses required streaming. A persistent socket daemon breaks shared hosting. H1 must establish the viable worker budget. |
| 02 State · constitution IV–V, PRD App A | Transactional relational records for share, participant, approval, expiry and redacted audit. Bind approval to identities and share. Expiry or closure wins over stale approval. Keep signaling events short-lived and separate. | Process memory cannot support worker changes. Compare two concurrent approvals, close versus join and cursor expiry on paper. Require one valid transition and no resurrection. Decide retention and purge owner before schema work. |
| 03 Identity · PRD §3, Sprint 4 | Preserve provider independence. Compare a local test issuer with a candidate deployment issuer on discovery, stable issuer/subject, display claims, callback restrictions, test access and logout. | Reject email-only identity. Require distinct subjects with identical display names to remain distinguishable. Record issuer choice or assign identity lead a pre-S4 sandbox trial. No live credentials. |
| 04 Worker · constitution Frontend, PRD §12 | Dedicated hashing worker with bounded input and cancellation. Keep UI scheduling separate. | Reject whole-file buffering and main-thread hashing. The owner selected a pinned streaming SHA-256 dependency for large transfers under Constitution Amendment 1.3.0. In Sprint 1, verify bounded-memory file-slice updates, known-answer outputs, cross-implementation equality, cancellation and UI scheduling; keep E2EE and key operations in WebCrypto. |
| 05 Recovery · PRD §8, FR-RESUME-001–016 | Version local metadata by share, transfer and file. Commit ranges only after durable writes. Recheck permission, identity and quota on restore. | Server checkpoints and file blobs in IndexedDB violate boundaries. Walk through crash between write and checkpoint, lost handle, migration failure and denied storage. Require safe retransmission or announced session-only degradation. |

| 06 Boundaries | Browsers own files, peer verification and local recovery. Laravel owns authorisation and lifecycle. Issuer owns identity. | Reject server byte forwarding. Draw normal and failure sequences with trust boundaries and owners. |
| 07 Hosting | Qualify the shared-host profile using H1. | Compare an alternative compliant PHP host if unsupported. No daemon dependency. |
| 08 Completion | Per-file peer verification precedes one approved receiver attestation for the manifest. | Reject first-file closure. F4 tests terminal races and duplicates. |
| 09 Capabilities | Use PRD §8.2 and Appendix D. | Reject blanket recovery promises. Record preflight and visible fallback for each tier. |
| 10 Framing | Keep 68-byte header and test negotiated limits in F2. | Compare smaller permitted chunks. Escalate protocol changes for review before adoption. |
| 11 Privacy | Separate minimal audit events from aggregate health metrics. | Reject payload logging. Require retention, deletion evidence and access review per class. |
| 12 Delivery | Locked builds and disposable package promotion. | Reproduce on a second clean local profile (no hosted CI). No production access or credentials. |

The following are proposed study thresholds. Delivery, product and engineering record target profiles and approve thresholds before collecting observations. Freeze inputs, record all attempts and rerun any changed protocol under a fresh revision. Limits are planning assumptions, not achieved results. See [the contract](contracts/evidence.md) for disposition.

## H1 — shared host and transport

Backend records provider and plan, PHP version and extensions, 60-second execution cap, worker limit W, reserved slots R ≥ 1, memory and connection quotas, proxy buffering and idle timeouts, HTTPS, database engine, migration and rollback rights. Confirm two peers per active share, agreed peak shares S and C = 2S simultaneous streams. Require C ≤ W − R. Document available shares per pool and per worker. Unknown limits mean inconclusive.

On an authorised isolated host run synthetic events without application endpoints. Test each transport at one and C clients for 15 minutes per cell. Send a numbered event every five seconds per client, plus one ordinary request per second. Record p50, p95, maximum, worker peaks, errors, cursor gaps and repeats. Require ordinary request p95 ≤ 1 s, event p95 ≤ 2 s, no lost or double-applied events or failed ordinary probes, peak stream occupancy ≤ W − R. Verify incremental SSE delivery and varied planned closes within 25–55 s. Force the following in separate trials.

1. Disconnect after ID 2 of 5. Resume from Last-Event-ID or equivalent poll cursor. Apply 3–5 once. An expired cursor requires explicit resynchronisation. Reject a cursor bound to a different share.
2. Open a second stream for the same user/share. Observe replaced on the first before closure and delivery only to the surviving stream.
3. Interrupt SSE, require automatic poll continuation within five seconds without user intervention. Compare decoded fields and identical error rules. Rehearse exhaustion only in a local capped pool and confirm ordinary probes recover when slots free up.

## B1 — direct connectivity

Initial target is latest-two Chrome, Edge and Firefox with current Safari across physical LAN, separate consumer networks and blocked-direct cells. The owner narrowed current-stage B1 to two browsers on the same network. Run three ICE-only attempts for the available pair, STUN only, no data channel or files, and record elapsed time and candidate types without addresses. This stage used Chrome 159 and Safari 27.3.1 on one Mac: 3/3 same-host connections. It does not establish physical-LAN or consumer-network performance, blocked-path safe stops, the latest-two matrix or cross-device behavior. Carry those cells forward; samples establish feasibility only.

## U1 — formative comparison walkthrough

At this stage, the owner conducts one structured desk walkthrough of printed mock flows for match, mismatch, silence, expired approval, refresh and unavailable storage. Record which instructions and gates are explicit and any unsafe or ambiguous paths. This owner-only pass is formative and cannot satisfy the original unaided-comprehension threshold. Defer participant U1 until two pairs unfamiliar with the design, including one pair with little transfer experience, can be recruited; then capture anonymous decisions/prompts, require zero unsafe starts and retest any error. Do not infer population rates from the owner walkthrough.

## Early feasibility studies

| Study | Method and evidence | Acceptance |
|---|---|---|
| F1 · Frontend | Isolated local synthetic input at 64 MiB and 1 GiB, no transfer. Record worker API availability, scheduling context, cancellation, memory, UI probe delays and reference digest agreement. Account for every buffer in a 100 GB projection. | Require equal whole-file results, bounded incremental working memory (proposed ≤128 MiB above baseline), p95 UI probe delay ≤100 ms and cancellation within one second. Use the pinned streaming SHA-256 exception from Constitution 1.3.0; do not combine chunk hashes or author/fork a primitive. Projection is not a 100 GB run. |
| F2 · Frontend | Record negotiated send limits on production browser pairs in an isolated fixture. Compare 64 KiB, 1 MiB and 4 MiB plus 68 bytes each against both directions. | Document a permitted common size for each pair or hold. Require the default to fit or obtain a reviewed selection change. Mark unsupported sizes unusable. S7 still tests actual frames. |
| F3 · Frontend | Walk a local synthetic partial output through pre-write, post-write/pre-checkpoint and post-checkpoint interruption. Include concurrent tabs, revoked handles, quota denial, version mismatch, eviction and a different manifest. | Only one writer. Advertise durable validated ranges only. Otherwise retransmit or restart safely with disclosed degradation under §8.2. Record migration or safe discard. |
| F4 · Backend and security | Tabletop with two files, wrong actor, duplicate approvals, failed comparison reported twice, silence, attempts 1–3, unlock, regeneration, expiry, close/join races, missing report and retry. | One authoritative transition per transaction, no resurrection and no unauthorised, stale, premature or out-of-state peer event closes a share. The approved receiver may trigger closure only through a validated whole-manifest `transfer_complete` attestation; the server cannot independently observe file verification. Record this residual risk. |

For F1 measure time from cancellation request to stopped worker and use a fixed 50 ms main-thread timer to record scheduling delays. For F2 use metadata only and no file bytes. For F3 use disposable synthetic local content. No production transfer is authorised. For all four studies record the observed limit, counterexample, compatible alternative if any and impact on the next phase.

## Selection and state rules

ADR 03 requires discovery, issuer/subject identity, distinct display cues, callback restrictions, session termination and test access. Reject any failing candidate. Score remaining options 0–5 on support (40%), operational cost (30%) and portability (30%). Identity lead documents evidence and recommends the highest score. Product and security decide ties or commission a dated pre-S4 trial.

ADR 02 must specify one transaction for state/version check, actor check, transition and audit. Scope deduplication by share, actor and message ID. Persist only allowed metadata, maintain a separate bounded event journal, define replay expiry, and test close versus approval in both orders. Distinguish authoritative server state from local transfer progress.
