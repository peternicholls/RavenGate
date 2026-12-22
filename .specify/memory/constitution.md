# RavenGate Constitution

## Core Principles

### I. Direct-Only Transfer (NON-NEGOTIABLE)

File bytes travel **only** between sender and receiver browsers. **RavenGate operates no relay of any kind** — no TURN server, no byte-forwarding service, no server-side storage of file content at any point in the system. If a direct ICE path cannot be established, the transfer **does not proceed** — it fails with clear, actionable diagnostics. This is the product's core promise and cannot be compromised for convenience, success-rate metrics, or feature parity.

**Scope of the "no relay" promise.** The promise binds infrastructure RavenGate operates, ships, or configures. Tailnet Mode runs over a network the *user* controls (their own tailnet). Tailscale may route that traffic through a DERP relay when it cannot establish a direct WireGuard path, and the browser cannot reliably detect whether the underlying path is direct or DERP (PRD §6.2). Tailnet Mode therefore does not breach this principle, provided **all** of the following hold:

- Tailnet Mode is strictly opt-in and off by default.
- The mandatory PRD §6.2 disclosure is shown to both parties before the transfer begins.
- RavenGate ships, configures, or operates no DERP or other relay endpoint.
- Failure UX never presents Tailnet Mode as a guaranteed-direct fallback.

**Enforcement:**
- No TURN server configuration exists in any deployment.
- Signaling server brokers SDP/ICE only; it never sees file bytes or decryption keys.
- Failure UX must explain *why* the transfer failed and what the user can do — never offer a relay fallback.
- Tailnet Mode is a connectivity *enhancer*, not a relay; it carries the explicit DERP disclosure above and remains strictly opt-in.

### II. Trust Before Bytes (NON-NEGOTIABLE)

No file data flows until **all** trust gates are passed in order:

1. **OIDC Authentication** — Both sender and receiver must be authenticated via OpenID Connect.
2. **Explicit Approval** — Sender sees the receiver's identity claim and must explicitly approve the join request.
3. **SAS Verification** — Both parties independently compute and compare a Short Authentication String derived from DTLS fingerprints. Transfer does not begin until both confirm.
4. **Integrity Verification** — Receiver verifies whole-file SHA-256 after transfer completion (all versions). App-layer E2EE (v1.5+) adds per-chunk AES-GCM authentication.

**Enforcement:**
- Data channel open is gated on SAS confirmation state.
- Any trust-gate failure is terminal for that session; no bypass paths exist.
- A failed SAS confirmation immediately terminates the attempt, invalidates its approval and prohibits data. A retry requires fresh authentication checks, approval and bilateral confirmation. Count each distinct failed attempt once per share, atomically across peers and reconnects. A mismatch or explicit negative comparison counts. Silence blocks progress and a timeout terminates the attempt without incrementing the mismatch count. A refresh alone is not a failure.
- On failure three lock the share against further joins. Only an authenticated sender unlock resets the count on that share. Regeneration retires the old code and starts a new share at zero. Success and reconnect do not reset the count. Expiry and closure are terminal and cannot be reversed by unlock.
- **Refresh-resume does not bypass the trust gates.** A page refresh destroys the DTLS connection, so the certificate fingerprints — and therefore the SAS — change. Sender approval carries over from persisted share state, but both peers MUST re-derive and re-confirm SAS against the new fingerprints before resumed bytes flow. A pre-refresh SAS confirmation MUST NOT be reused, and resume MUST fail closed if any gate cannot be re-established.

### III. Integrity First

Integrity is verified at two layers:

- **v1:** WebRTC DTLS provides transport confidentiality and integrity. Whole-file SHA-256 verified by receiver after completion. Chunk correctness ensured by WebRTC reliable transport + protocol sequencing.
- **v1.5+:** Per-chunk AES-256-GCM encryption/authentication with AAD covering frame headers (bytes 0–51). ECDH P-256 key agreement via WebCrypto. HKDF-SHA-256 key derivation bound to DTLS fingerprints. Nonce uniqueness guaranteed by construction (HMAC of session_salt × file_id × chunk_index).

**Enforcement:**
- Hash mismatch is a terminal failure; partial data is never presented as complete.
- AES-GCM tag verification failure discards the chunk; decryption never proceeds on failed authentication.
- WebCrypto remains the only API for ECDH, HKDF, AES-GCM, nonce derivation and application-layer cryptographic operations. Whole-file SHA-256 may use the narrowly approved pinned streaming library in Amendment 1.3.0; RavenGate must not author or fork a hash primitive.

### IV. No Server-Side File Storage

File bytes are never persisted on any server. The control plane stores only:

- Share metadata (IDs, codes, expiry, state machine positions)
- Participant identity claims (for approval workflow)
- Audit events (approval, rejection, SAS confirmation, failures — no file content)
- Resume metadata lives client-side only (IndexedDB / File System Access API)

**Enforcement:**
- No file upload endpoints exist in the control plane.
- Server databases contain no blob storage, no temp file directories for transfer content.
- Logging and telemetry must never include file bytes, decryption keys, or plaintext content.

### V. Resumability by Design

Transfers must survive browser refresh, network hiccups, and tab suspension where platform capabilities permit. Resume state is persisted client-side:

- Transfer manifest → IndexedDB
- Received chunk range map → IndexedDB (sparse range list)
- Per-file SHA-256 → IndexedDB
- Received file bytes → File System Access API (where available)
- In-flight buffers → Memory only (never persisted)

**Enforcement:**
- File bytes are never stored in IndexedDB.
- Graceful degradation is explicit: if IndexedDB is unavailable, resume degrades to "within session only" and the user is informed.
- Storage quota is checked before transfer starts; users are warned if capacity is insufficient.
- Mobile browsers are best-effort; resume across browser kills is not promised.

## Security Requirements

### Cryptographic Standards

| Parameter | Specification |
|-----------|---------------|
| Transport encryption | WebRTC DTLS (mandatory, all versions) |
| App-layer cipher (v1.5+) | AES-256-GCM per chunk |
| Key agreement | ECDH P-256 via `crypto.subtle.generateKey` |
| Key derivation | HKDF-SHA-256 with context binding |
| Nonce derivation | HMAC-SHA-256(session_salt, domain_sep ‖ file_id_be64 ‖ chunk_index_be64), truncated to leftmost 96 bits |
| Session salt | 128 bits, `crypto.getRandomValues`, regenerated per session |
| File hash | SHA-256 (whole-file, all versions) |
| Chunk checksum | CRC-32C (diagnostics only in E2EE mode; covered by AAD) |

### Nonce Uniqueness (v1.5+)

- `file_id` is a uint64 session-scoped counter starting at 1, assigned by sender.
- Uniqueness is guaranteed by construction: `(file_id, chunk_index)` pairs are unique within a session.
- Session salt is fixed for the session; regenerated on session restart.
- Domain separator: `"p2pt-chunk-nonce-v1"` (hardcoded constant).

### AAD Requirement (v1.5+)

AES-GCM AAD **must** cover bytes 0–51 of each chunk frame:
- Common header (bytes 0–31)
- `payload_len` (bytes 32–35)
- `crc32c` (bytes 36–39)
- `nonce` (bytes 40–51)

This prevents ciphertext transplantation to different file/offset positions.

### Rate Limits & Abuse Controls

| Control | Limit |
|---------|-------|
| Active shares per user | 10 |
| Share creations per user per hour | 50 |
| Join attempts per share code per IP per hour | 5 |
| Failed join backoff | Exponential, starting 30s |
| Share lock (brute-force) | 20 failed joins across all IPs within 1 hour |
| SAS failures before lock | 3 |
| Max ICE candidates per session | 200 |
| Max concurrent sessions per user | 3 |
| Signaling message rate | 60 messages/minute per session |

### Signaling Security

- All signaling over HTTPS/WSS only.
- Share codes are join tokens, not transfer tokens; expire after 24 hours or manual close.
- For single-transfer shares (production default), `transfer_verified` confirms one file between peers only. Only after every file in the accepted manifest verifies may the approved receiver send `transfer_complete` for the active transfer. The control plane checks identity, share and lifecycle state, then atomically closes and invalidates the code once. It relies on receiver attestation and cannot observe peer verification. Reject wrong, stale or out-of-state reports. Duplicate accepted reports have no further effect. A missing report never implies success. Allow idempotent retry while active and preserve expiry and manual closure.
- SDP offer/answer ≤ 8 KB; ICE candidate messages ≤ 512 bytes; batch max 20 candidates.
- Oversized messages rejected with HTTP 413.

### Key Material Handling

- Server never sees `app_key`, ECDH public keys, or decryption material.
- Logging redacts keys, plaintext, and sensitive crypto internals.
- Key lifecycle: ephemeral per session; secure cleanup on session end.

## Technology Constraints

### Frontend

- **Framework:** SvelteKit + TypeScript
- **Transfer engine:** TypeScript + Web Workers; large-file SHA-256 uses the pinned streaming implementation from Amendment 1.3.0 in bounded file slices, with worker event-loop yields and cancellation
- **Storage:** IndexedDB (metadata), File System Access API (file bytes where available)
- **No tracking parameters:** All documentation links use clean URLs. No `utm_source`, `oai_citation`, or tracking fragments in source, comments, or docs.

### Backend (Control Plane)

- **Framework:** Laravel (PHP)
- **Auth:** OIDC (provider-agnostic)
- **Signaling transports:** SSE (primary) + long-poll (fallback); both must be implemented with identical message contracts.
- **PHP hosting constraint:** SSE stream lifetime capped at 25–55 seconds (randomized). Max one SSE stream per user/share. PHP `max_execution_time` set to 60s.
- **Deployable on shared hosting** — no daemon processes, no WebSocket server requirement.

### Data Plane

- **Protocol:** WebRTC data channels, ordered + reliable (`protocol: "p2p-transfer-v1"`)
- **ICE:** STUN only. No TURN. `iceTransportPolicy: "all"` for normal mode.
- **Flow control:** Application-layer sliding window (default 32 chunks, range 4–256). Window increases +2/RTT on clean ACK, halves on NACK.
- **Chunk size:** Default 1 MiB (range 64 KiB – 4 MiB).
- **Max frame size:** 4 MiB + 68 bytes (maximum chunk size + chunk frame header). The default configuration produces 1 MiB + 68-byte frames.

### Browser Support

| Tier | Browsers | Guarantees |
|------|----------|------------|
| Production-recommended | Chrome/Edge latest 2 | Full feature set including resume across refresh |
| Supported | Firefox latest 2 | No FSAPI; resume = session only; no folder pick |
| Best-effort | Safari latest | Backgrounding kills transfer; no FSAPI; ~2 GB max tested |
| Not supported | IE, Legacy Edge, Opera Mini | — |

Safari-specific limitations must be documented in user-facing help, not silently papered over.

## Development Workflow

### Sprint Phase Model

Work is organized into 8 sequential phases (001–008). Each phase has:
- Explicit scope and out-of-scope boundaries
- Deliverables with acceptance criteria
- Identified risks and mitigations
- Definition of Done

Phases must be completed in order; later phases depend on earlier phase outputs.

**Scoped exception (Constitution 1.1.0):** a phase may contribute a bounded subset of its work earlier where a release gate requires it. Phase 007's v1-critical subset — ICE failure UX, no-TURN disclosure, browser-support gating, and Tailnet Mode UI — is delivered at the v1.0 release gate between Phase 005 and Phase 006, because PRD §11.2, §11.3, and §6.4 commit those to v1. The remainder of Phase 007 follows afterwards. This exception does **not** apply to Phases 001–005, which remain strictly ordered.

### Testing Requirements

- **Protocol conformance:** Frame encoder/decoder must pass byte-level tests against PRD Appendix B.
- **State machine tests:** All sender/receiver/reconnect state transitions tested including edge cases.
- **Crypto tests (v1.5+):** Nonce uniqueness proofs, AAD mismatch rejection, tamper detection, key derivation verification.
- **Integration tests:** End-to-end signaling → approval → SAS → transfer flows.
- **Browser compatibility:** Transfer scenarios validated across supported browser matrix.

### Code Quality

- TypeScript strict mode; no `any` unless justified in code review.
- All protocol constants defined in single source-of-truth module.
- Structured logging with redaction of sensitive material.
- No dead code paths for relay/TURN fallback (they don't exist).

### Review Gates

- Constitution compliance checked at plan phase.
- Security-sensitive changes (crypto, auth, rate limits) require explicit security review.
- Phase exit criteria must be met before next phase begins.

## Governance

This constitution is the authoritative governance document for RavenGate. All implementation decisions, code reviews, and architectural choices must comply with these principles.

**Amendment process:**
1. Proposed changes documented with rationale.
2. Security implications assessed (especially for trust-gate and crypto changes).
3. Approval by project maintainer required.
4. Affected specs, plans, and tests updated to reflect changes.

**Precedence:**
- This constitution supersedes all other practices and preferences.
- Where PRD and constitution conflict, constitution prevails.
- Complexity must be justified against these principles; simplicity wins ties.

**Version**: 1.3.0 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-22

---

## Amendment Log

### 1.3.0 — 2026-12-22

The maintainer directed that large transfers remain the product goal and selected bounded-memory streaming SHA-256 for whole-file integrity. Native `SubtleCrypto.digest()` is one-shot and a 1 GiB input exceeds the approved 128 MiB working-memory target before overhead. This narrow exception is for whole-file SHA-256 only; ECDH, HKDF, AES-GCM and nonce operations remain WebCrypto-only.

1. Use pinned `@noble/hashes` 2.5.1 SHA-256 incremental `create().update().digest()` in the dedicated worker, reading file slices no larger than 4 MiB. RavenGate must not author or fork the primitive.
2. Keep whole-file SHA-256 outputs standard and interoperable. Hash mismatch remains terminal. Cross-check known-answer vectors and streamed outputs against Node/OpenSSL, and test cancellation, browser worker responsiveness and memory.
3. Do not serialize/persist the library's internal hash state. After refresh, re-read durable file slices and recompute the whole-file hash as required by the transfer contract.
4. The published independent audit found in package documentation covers v1.0.0, not v2.5.1. The owner records this assurance limit and checks the pinned release/source and its test vectors before product integration; this amendment does not claim a current third-party audit.

### 1.2.0 — 2026-12-22

The project maintainer approved both amendments on 2026-12-22. This resolves the rules raised in C01 and C02. Sprint 1 evidence and phase acceptance remain separate.

1. Separate terminal attempt failure from the existing three-failure share lock. This prevents continuation after mismatch and avoids two peers counting the same incident twice.
2. Separate peer verification from manifest closure. This avoids premature invalidation during multi-file transfers. A dishonest approved receiver can misreport its own outcome. Neither logs nor UI may describe that report as independent server verification.

### 1.1.0 — 2026-12-22

1. **Principle I — scoped the "no relay" promise to RavenGate-operated infrastructure.**
   *Rationale:* Principle I forbade any relay "at any point in the system" while the same principle permitted Tailnet Mode with a DERP disclosure. PRD §6.2 states a tailnet path may fall back to DERP and that the browser cannot detect it, so the two clauses contradicted each other. The promise is now stated against infrastructure RavenGate operates, ships, or configures, with Tailnet Mode admitted under four named conditions.

2. **Principle II — refresh-resume trust-gate rule added.**
   *Rationale:* Resume-after-refresh was specified as persisting `TRANSFERRING` state, but no document stated whether the trust gates re-run. A refresh destroys the DTLS connection and changes the fingerprints behind the SAS, so a naive resume would have been a trust-gate bypass. Sender approval now carries over; SAS re-confirmation is mandatory and resume fails closed otherwise.

3. **Data Plane — max frame size corrected from 1 MiB + 68 bytes to 4 MiB + 68 bytes.**
   *Rationale:* PRD Appendix C.6 permits chunks up to 4 MiB, which cannot fit in a 1 MiB + 68-byte frame. The frame bound is now derived from the maximum chunk size. The 4 MiB ceiling is **not** yet validated against browser SCTP max-message-size limits; a spike is required in Sprint 7 before it is treated as settled.

4. **Development Workflow — scoped exception to the phase-ordering rule.**
   *Rationale:* The v1.0 release gate sits between Phase 005 and Phase 006, but PRD §11.2, §11.3, and §6.4 commit ICE failure UX, the no-TURN disclosure, browser-support gating, and Tailnet Mode UI to v1. A strict reading of "phases must be completed in order" made those v1 commitments unreachable at the gate. Phase 007 may now deliver that bounded subset early; Phases 001–005 remain strictly ordered.