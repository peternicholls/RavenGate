# RavenGate — Requirements Specification

**Version:** 1.2.0
**Status:** Active
**Created:** 2026-12-21
**Updated:** 2026-12-26 (FR-SIG-014..016 added: the service steps back once peers connect directly; owner decision, not yet in the PRD)
**Source:** Derived from `/Devdocs/PRD.md` (v3.0) and sprint phase specifications
**Constitution:** `/.specify/memory/constitution.md`

---

## Purpose

This document decomposes the RavenGate PRD into traceable, testable requirements. Every requirement has a unique ID, a source PRD section, and a mapped sprint phase for implementation. Requirements are the authoritative input for feature specifications, implementation plans, and task generation.

---

## 1. Functional Requirements

### 1.1 Share Lifecycle (FR-SHARE)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-SHARE-001 | System MUST allow authenticated users to create a share with a generated share code. | §4.4 | 003 |
| FR-SHARE-002 | Share codes MUST expire after 24 hours or when manually closed by the sender. | §4.4 | 003 |
| FR-SHARE-003 | System MUST support single-transfer mode (default for production): share closes and code invalidates after the approved receiver sends `transfer_complete` for the verified manifest. | §4.4 | 003 |
| FR-SHARE-004 | A share code MAY be used multiple times to request access until expiry; only one receiver can be approved at a time. | §4.4 | 003 |
| FR-SHARE-005 | Approving a new receiver MUST invalidate any pending request. | §4.4 | 003 |
| FR-SHARE-006 | System MUST enforce max 10 active shares per authenticated user. | §10 | 003 |
| FR-SHARE-007 | System MUST enforce max 50 share creations per user per hour. | §10 | 003 |
| FR-SHARE-008 | Sender MUST see receiver's identity claim before approving or rejecting a join request. | §3 | 003 |

### 1.2 Authentication & Identity (FR-AUTH)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-AUTH-001 | System MUST require OIDC authentication for both sender and receiver before any share operation. | §3 | 003 |
| FR-AUTH-002 | System MUST ingest verified identity claims from the OIDC provider. | §3 | 003 |
| FR-AUTH-003 | System MUST enforce authenticated-only share creation and join requests. | §3 | 003 |
| FR-AUTH-004 | System MUST bind authorization checks to share ownership and participant role. | §3 | 003 |

### 1.3 Approval Gate (FR-APPROVE)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-APPROVE-001 | Receiver join request MUST appear to sender for explicit allow/deny action. | §3 | 003 |
| FR-APPROVE-002 | Data-plane progression MUST be blocked until sender approval is granted. | §3 | 003 |
| FR-APPROVE-003 | System MUST implement lifecycle states: created, pending approval, approved, rejected, expired. | §3 | 003 |
| FR-APPROVE-004 | Rejection and expiry paths MUST be explicit, test-covered, and user-visible. | §3 | 003 |

### 1.4 SAS Verification (FR-SAS)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-SAS-001 | System MUST derive SAS from DTLS fingerprints: `sas_input = SHA-256(fp_sender ‖ fp_receiver)`, `sas_string = base32(sas_input[0:5])` (8-character base32). | §7.3 | 003 |
| FR-SAS-002 | Both peers MUST independently compute and display the SAS string. | §7.3 | 003 |
| FR-SAS-003 | Bilateral SAS confirmation MUST be required before transfer state can progress. | §3 | 003 |
| FR-SAS-004 | System MUST block data-plane start when SAS confirmation is missing or mismatched. | §3 | 003 |
| FR-SAS-005 | System MUST terminate each failed attempt immediately, count each failed comparison once per share and lock after three; require sender to explicitly unlock or re-generate. | §10 | 003 |
| FR-SAS-006 | System MUST log SAS failures for abuse monitoring (event + timestamp + share_id hash; no file content). | §10 | 003 |

### 1.5 Transfer Protocol (FR-TRANSFER)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-TRANSFER-001 | System MUST implement manifest exchange: sender sends `transfer_manifest` with file metadata; receiver replies `manifest_ack` or `manifest_reject`. | §5.3 | 004 |
| FR-TRANSFER-002 | Default chunk size MUST be 1 MiB (range: 64 KiB – 4 MiB). | §5.3, App C | 004 |
| FR-TRANSFER-003 | Sender MUST maintain a sliding window (default: 32 chunks in-flight, configurable 4–256). | §5.3 | 004 |
| FR-TRANSFER-004 | Receiver MUST send `chunk_ack` as sparse ranges: `{ received: [[start, end], ...] }`. | §5.3 | 004 |
| FR-TRANSFER-005 | Sender MUST retransmit missing chunks on NACK or gap detection. | §5.3 | 004 |
| FR-TRANSFER-006 | System MUST send keepalive `ping`/`pong` every 15 seconds during transfer. | §5.3 | 004 |
| FR-TRANSFER-007 | Sender MUST send `transfer_done` per file with its whole-file SHA-256; receiver replies `transfer_verified` or `transfer_hash_mismatch` for that file. Only the approved receiver may report manifest completion, after every file is verified. | §5.3 | 004 |
| FR-TRANSFER-008 | System MUST support multi-file transfers with per-file progress tracking. | §12 | 004 |
| FR-TRANSFER-009 | Window MUST increase +2 chunks/RTT on clean ACK run; halve on NACK. | App B.4 | 004 |
| FR-TRANSFER-010 | `file_id` MUST be a uint64 session-scoped counter starting at 1, assigned by sender. | App C.2 | 004 |

### 1.6 Signaling (FR-SIG)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-SIG-001 | System MUST support both SSE (primary) and long-poll (fallback) transports with identical message contracts. | §4.1 | 002 |
| FR-SIG-002 | SSE stream MUST be closed server-side after 25–55 seconds (randomized to avoid thundering-herd). | §4.2 | 002 |
| FR-SIG-003 | Client MUST reconnect automatically using `Last-Event-ID` after SSE closure. | §4.2 | 002 |
| FR-SIG-004 | Server MUST enforce max one SSE stream per user/share; second stream invalidates first with `{type:"replaced"}` event. | §4.2 | 002 |
| FR-SIG-005 | Each SDP offer/answer MUST fit inside the complete signaling envelope. Each serialized ICE candidate object MUST be ≤ 512 UTF-8 bytes. | §4.2 | 002 |
| FR-SIG-006 | Clients MUST split ICE batches so each serialized envelope fits both the 20-candidate and 8 KiB limits. | §4.2 | 002 |
| FR-SIG-007 | System MUST reject oversized messages with HTTP 413. | §4.2 | 002 |
| FR-SIG-008 | All signaling messages MUST use the canonical JSON envelope: `type`, `version`, `msg_id`, `timestamp`, `share_id`, `payload`. | App B.1 | 002 |
| FR-SIG-009 | System MUST reject messages with unknown protocol version. | App B.1 | 002 |
| FR-SIG-010 | The complete serialized JSON envelope MUST be ≤ 8 KiB (8,192 UTF-8 bytes) across both transports; server rejects oversized requests with HTTP 413. | App B.1 | 002 |
| FR-SIG-011 | System MUST enforce max 200 ICE candidates relayed per session. | §10 | 002 |
| FR-SIG-012 | System MUST enforce max 3 concurrent sessions per user. | §10 | 002 |
| FR-SIG-013 | Signaling message rate limit: 60 messages/minute per session. | §10 | 002 |
| FR-SIG-014 | An approved peer with a direct connection MUST be able to report it and give up its held connection to the service without ending its session or approval. The service MUST accept the report only for the current setup attempt, after both peers have confirmed it, and MUST NOT treat it as proof of a connection or transfer. | Spec 002 FR-047 | 002 |
| FR-SIG-015 | A peer that has stepped back MUST check in at the interval the service gives (initially 60 seconds). A failed check-in MUST NOT stop the client or the direct connection. The service MUST end the session after the direct period (initially 10 minutes) without contact. | Spec 002 FR-040, FR-048 | 002 |
| FR-SIG-016 | A peer MUST be able to report a lost direct connection. A report for the current attempt MUST start one new attempt under the existing approval, and both peers MUST confirm again. No new attempt starts after completion has been accepted. | Spec 002 FR-049 | 002 |

### 1.7 Resumability & Storage (FR-RESUME)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-RESUME-001 | System MUST persist transfer manifest in IndexedDB. | §8.1 | 005 |
| FR-RESUME-002 | System MUST persist received chunk range map in IndexedDB (sparse range list). | §8.1 | 005 |
| FR-RESUME-003 | System MUST persist per-file SHA-256 in IndexedDB. | §8.1 | 005 |
| FR-RESUME-004 | System MUST write received file bytes via File System Access API (where available); incrementally. | §8.1 | 005 |
| FR-RESUME-005 | File bytes MUST NEVER be stored in IndexedDB. | §8.1 | 005 |
| FR-RESUME-006 | If IndexedDB is unavailable or quota exceeded, resume MUST degrade to "within session only" and user MUST be informed. | §8.2 | 005 |
| FR-RESUME-007 | If File System Access API is unavailable, received bytes MUST accumulate in memory and be offered as single download on completion. | §8.2 | 005 |
| FR-RESUME-008 | System MUST warn user before transfer if estimated file size > 500 MB and FSAPI is unavailable. | §8.2 | 005 |
| FR-RESUME-009 | System MUST check `navigator.storage.estimate()` before starting transfer; warn if available quota < 110% of manifest total size. | §8.3 | 005 |
| FR-RESUME-010 | Reconnect sub-machine MUST implement: RECONNECTING → ICE restart → RESYNC (exchange resume maps) → TRANSFERRING. | App A.3 | 005 |
| FR-RESUME-011 | Reconnect MUST fail after 3 attempts + 30s total elapsed. | App A.3 | 005 |
| FR-RESUME-012 | On the production-recommended tier (Chrome/Edge), states `SHARE_CREATED`, `WAITING_REQUEST`, `TRANSFERRING` (with resume map), and `COMPLETE` MUST survive page refresh. Recovery of file ranges requires the capabilities in PRD §8.2. Other tiers follow that matrix and PLAT-BROWSER-002..004. | App A.1, App D | 005 |
| FR-RESUME-013 | After a page refresh, the OIDC session MUST be re-established and sender approval MUST carry over from persisted share state without re-prompting the sender. | App A.1, Const. II | 005 |
| FR-RESUME-014 | A refresh destroys the DTLS connection, so both peers MUST re-derive and re-confirm SAS against the new fingerprints before resumed bytes flow. A pre-refresh SAS confirmation MUST NOT be reused. | Const. II | 005 |
| FR-RESUME-015 | If any trust gate cannot be re-established after refresh, resume MUST fail closed with a user-facing diagnostic. No trust-gate bypass path MAY exist. | Const. II | 005 |
| FR-RESUME-016 | The receiver MUST checkpoint only durably committed ranges and advertise only validated ranges in post-refresh `resume_accept`. The sender MUST retransmit unconfirmed ranges at their original offsets. The receiver MUST inform the user if the affected file must restart from zero. | §8.1 | 005 |

### 1.8 Encryption — App-Layer E2EE (FR-E2EE) *(v1.5+)*

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-E2EE-001 | System MUST generate ephemeral ECDH P-256 key pairs via `crypto.subtle.generateKey` for both peers. | §7.2 | 006 |
| FR-E2EE-002 | Public keys MUST be exchanged over the established WebRTC data channel (after SAS confirmation). | §7.2 | 006 |
| FR-E2EE-003 | ECDH shared secret MUST be derived via `crypto.subtle.deriveBits`. | §7.2 | 006 |
| FR-E2EE-004 | App key MUST be derived: `HKDF-SHA-256(ikm=ecdh_shared_secret, salt=<empty>, info="p2pt-e2ee-v1" ‖ share_id ‖ fp_sender ‖ fp_receiver)`. | §7.2 | 006 |
| FR-E2EE-005 | SAS confirmation MUST complete before the ECDH key exchange frame is sent. | §7.3 | 006 |
| FR-E2EE-006 | Each chunk MUST be encrypted with AES-256-GCM; AAD MUST cover bytes 0–51 of the chunk frame. | §7.4 | 006 |
| FR-E2EE-007 | Decryption MUST fail and chunk MUST be discarded if the authentication tag does not verify. | §7.4 | 006 |
| FR-E2EE-008 | Nonce MUST be derived: `HMAC-SHA-256(session_salt, "p2pt-chunk-nonce-v1" ‖ file_id_be64 ‖ chunk_index_be64)` truncated to leftmost 96 bits (12 bytes). | App C.4 | 006 |
| FR-E2EE-009 | Session salt MUST be 128 bits, generated with `crypto.getRandomValues`, fixed for the session. | App C.3 | 006 |
| FR-E2EE-010 | Session restart (new share or reconnect after FAILED) MUST regenerate `session_salt`. | App C.3 | 006 |
| FR-E2EE-011 | `file_id_be64` and `chunk_index_be64` MUST each be encoded as unsigned big-endian 64-bit integers. | App C.4 | 006 |
| FR-E2EE-012 | Server MUST NEVER see `app_key` or either ECDH public key. | §7.2 | 006 |
| FR-E2EE-013 | In E2EE mode, AES-GCM tag is authoritative for chunk integrity; `crc32c` is optional diagnostics only and MUST be covered by AAD if present. | §7.5 | 006 |

### 1.9 UX & Diagnostics (FR-UX)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-UX-001 | System MUST provide a `/test-network` page that gathers ICE candidates and reports STUN reachability. | §11.1 | 007 |
| FR-UX-002 | ICE failure MUST show: "Direct connection could not be established. Your network may be blocking peer-to-peer connections." | §11.2 | 007 |
| FR-UX-003 | ICE failure UX MUST offer: "Test your network" link, "Try again" button, "What can I do?" help link. | §11.2 | 007 |
| FR-UX-004 | System MUST NOT offer a relay fallback in failure UX. | §11.2 | 007 |
| FR-UX-005 | Share creation page MUST include no-TURN policy disclosure. | §11.3 | 007 |
| FR-UX-006 | Sender MUST be able to cap upload bandwidth via throttle slider (10/25/50/100 Mbps or unlimited). | §12 | 007 |
| FR-UX-007 | Battery-aware pause toggle MUST be best-effort: only shown when Battery Status API is available; otherwise hidden or marked "Not supported." | §12 | 007 |
| FR-UX-008 | SHA-256 computation MUST run in a dedicated Web Worker with `requestIdleCallback`-style yielding. | §12 | 007 |
| FR-UX-009 | Multi-file transfers MUST show per-file progress bars, not just aggregate. | §12 | 007 |
| FR-UX-010 | System MUST display ETA using rolling 30-second average throughput. | §12 | 007 |
| FR-UX-011 | System MUST provide downloadable JSON transfer log (start, chunk acks, pauses, completion). | §12 | 007 |

### 1.10 SvelteKit Add-on (FR-ADDON)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-ADDON-001 | Add-on MUST expose transfer engine as Svelte stores and components per PRD §13.1 package structure. | §13.1 | 008 |
| FR-ADDON-002 | Server-side signaling handler MUST use `+server.ts` endpoints supporting both SSE and long-poll. | §13.2 | 008 |
| FR-ADDON-003 | SSE implementation MUST respect §4.2 constraints: stream lifetime cap, one stream per user/share, payload limits. | §13.2 | 008 |
| FR-ADDON-004 | All documentation links MUST use clean URLs. No `utm_source`, `oai_citation`, or tracking fragments in source code, comments, or docs. | §13.3 | 008 |

### 1.11 Tailnet Mode (FR-TAILNET)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| FR-TAILNET-001 | Tailnet Mode MUST be strictly opt-in and off by default. | §6.1 | 007 |
| FR-TAILNET-002 | Tailnet Mode UI MUST show the mandatory PRD §6.2 disclosure — that a DERP fallback may carry file bytes through Tailscale infrastructure — to both parties before the transfer begins. | §6.2 | 007 |
| FR-TAILNET-003 | System MUST NOT claim Tailnet Mode guarantees a direct path or the absence of DERP relay. | §6.2 | 007 |
| FR-TAILNET-004 | System MUST provide Tailnet IP display and same-tailnet pre-flight guidance. | §6.1, §6.4 | 007 |
| FR-TAILNET-005 | Tailnet Mode MUST NOT change `iceTransportPolicy` from the browser side, and the system MUST NOT filter or prefer ICE candidates by IP prefix. | §5.1, §6.2 | 004 |
| FR-TAILNET-006 | Companion agent / Tailnet Direct MUST NOT be present in v1 or v1.5. | §6.3 | 008 |

---

## 2. Non-Functional Requirements

### 2.1 Performance (NFR-PERF)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| NFR-PERF-001 | UI thread MUST remain responsive during 100 GB+ transfers (hash in Web Worker). | §12 | 004, 007 |
| NFR-PERF-002 | System MUST sustain multi-GB file transfers without memory exhaustion. | §5.3 | 004 |
| NFR-PERF-003 | Throttle implementation MUST use window-size + inter-chunk delay control at application layer. | §12 | 007 |
| NFR-PERF-004 | ETA calculation MUST use rolling 30-second average throughput. | §12 | 007 |

### 2.2 Reliability (NFR-REL)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| NFR-REL-001 | Transfers MUST survive browser refresh on the production-recommended tier (Chrome/Edge) where IndexedDB and FSAPI are available; other tiers follow PLAT-BROWSER-002..004. | §8, App D | 005 |
| NFR-REL-002 | Transfers MUST survive network hiccup via reconnect sub-machine. | App A.3 | 005 |
| NFR-REL-003 | Transfers MUST survive tab suspension where platform permits. | §8 | 005 |
| NFR-REL-004 | Resume MUST skip only chunks confirmed in the receiver’s resume map. After refresh this map contains only validated durable ranges (FR-RESUME-016). | §8 | 005 |
| NFR-REL-005 | Recovery behavior MUST be deterministic across refresh, disconnect, and suspension. | §8 | 005 |

### 2.3 Security (NFR-SEC)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| NFR-SEC-001 | RavenGate MUST NOT operate, ship, or configure any TURN server, DERP endpoint, or other byte-relaying infrastructure in any deployment. | §2, §6.2 | All |
| NFR-SEC-002 | No server-side file storage MUST exist at any point. | §2 | All |
| NFR-SEC-003 | Signaling MUST operate over HTTPS/WSS only. | §4.4 | 002 |
| NFR-SEC-004 | Server MUST NEVER see file bytes or decryption keys. | §4, §7.2 | All |
| NFR-SEC-005 | RavenGate MUST NOT author or fork cryptographic primitives. ECDH, HKDF, AES-GCM and nonce operations MUST use WebCrypto. Whole-file SHA-256 MAY use the pinned streaming `@noble/hashes` 2.5.1 implementation in a dedicated worker under Constitution Amendment 1.3.0; known-answer, Node/OpenSSL cross-check, cancellation and bounded-memory checks are required. | §7.1, Const. III | 001, 004, 006 |
| NFR-SEC-006 | Logging MUST redact keys, plaintext, and sensitive crypto internals. | §7.2 | 006 |
| NFR-SEC-007 | Audit logs MUST NOT contain file content (event + timestamp + share_id hash only). | §10 | 003 |

### 2.4 Operability (NFR-OPS)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| NFR-OPS-001 | Control plane MUST be deployable on shared PHP hosting (no daemons, no WebSocket server). | §2 | 002 |
| NFR-OPS-002 | PHP `max_execution_time` MUST be set to 60s for SSE streams. | §4.2 | 002 |
| NFR-OPS-003 | System MUST document expected max concurrent shares per worker. | §4.2 | 002 |
| NFR-OPS-004 | Structured logs and metrics MUST capture stream churn, reconnect rates, and failures. | Phase 002 | 002 |
| NFR-OPS-005 | Runbooks MUST cover PHP worker budgeting and stream lifecycle behavior. | Phase 002 | 002 |

---

## 3. Protocol Requirements

### 3.1 Data Channel Frame Format (PROT-FRAME)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| PROT-FRAME-001 | All frames MUST use the 32-byte common header: `frame_type` (1B), `protocol_ver` (1B), `flags` (2B), `msg_seq` (4B), `file_id` (8B), `chunk_index` (8B), `byte_offset` (8B). All integers big-endian. | App B.2 | 004 |
| PROT-FRAME-002 | Chunk frames (0x01) MUST include extension: `payload_len` (4B), `crc32c` (4B), `nonce` (12B), `auth_tag` (16B), then payload (N bytes). Total header: 68 bytes. | App B.2 | 004 |
| PROT-FRAME-003 | Maximum frame size MUST be 4 MiB + 68 bytes (maximum chunk size + chunk frame header). The default configuration yields 1 MiB + 68-byte frames. | App B.2, App C.6 | 004 |
| PROT-FRAME-004 | JSON-control frames MUST use: `payload_len` (4B) + `json_payload` (N bytes UTF-8). | App B.2 | 004 |
| PROT-FRAME-005 | Control frames carry no file bytes and remain plaintext in both v1 and v1.5. | App B.2 | 004 |
| PROT-FRAME-006 | ACK JSON payload MUST NOT repeat `file_id` (carried in common header). | App B.3 | 004 |
| PROT-FRAME-007 | ACK ranges MUST be `[start_inclusive, end_inclusive]`; `missing` is a flat list. Max ACK payload: 4 KB. | App B.3 | 004 |
| PROT-FRAME-008 | If range map exceeds 4 KB, MUST split across multiple ACK frames (same `file_id` in header). | App B.3 | 004 |

### 3.2 Frame Type Codes (PROT-TYPE)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| PROT-TYPE-001 | `0x01` = chunk_data | App B.2 | 004 |
| PROT-TYPE-002 | `0x02` = chunk_ack | App B.2 | 004 |
| PROT-TYPE-003 | `0x03` = ping | App B.2 | 004 |
| PROT-TYPE-004 | `0x04` = pong | App B.2 | 004 |
| PROT-TYPE-005 | `0x05` = manifest_json | App B.2 | 004 |
| PROT-TYPE-006 | `0x06` = manifest_ack_json | App B.2 | 004 |
| PROT-TYPE-007 | `0x07` = transfer_done_json | App B.2 | 004 |
| PROT-TYPE-008 | `0x08` = transfer_verified_json | App B.2 | 004 |
| PROT-TYPE-009 | `0x09` = resume_offer_json | App B.2 | 005 |
| PROT-TYPE-010 | `0x0A` = resume_accept_json | App B.2 | 005 |
| PROT-TYPE-011 | `0x0B` = manifest_reject_json | App B.2 | 004 |
| PROT-TYPE-012 | `0x0C` = transfer_hash_mismatch_json | App B.2 | 004 |

### 3.3 Signaling Message Types (PROT-SIG)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| PROT-SIG-001 | `share_created` — sender → server (creates share room) | §4.3 | 002 |
| PROT-SIG-002 | `share_join` — receiver → server | §4.3 | 002 |
| PROT-SIG-003 | `share_request` — server → sender (receiver wants in) | §4.3 | 002 |
| PROT-SIG-004 | `share_approved` — sender → server | §4.3 | 002 |
| PROT-SIG-005 | `share_rejected` — sender → server | §4.3 | 002 |
| PROT-SIG-006 | `sdp_offer` — sender → server → receiver | §4.3 | 002 |
| PROT-SIG-007 | `sdp_answer` — receiver → server → sender | §4.3 | 002 |
| PROT-SIG-008 | `ice_candidate` — either → server → other | §4.3 | 002 |
| PROT-SIG-009 | `sas_confirm` — either → server → other | §4.3 | 002 |
| PROT-SIG-010 | `transfer_complete` — approved receiver → server → sender | §4.3, §4.4 | 002 |
| PROT-SIG-011 | `ping` / `pong` — either → server (keepalive) | §4.3 | 002 |

### 3.4 Flow Control Defaults (PROT-FLOW)

| ID | Parameter | Default | Range | PRD Source | Phase |
|----|-----------|---------|-------|------------|-------|
| PROT-FLOW-001 | Initial window size | 32 chunks | 4–256 | App B.4 | 004 |
| PROT-FLOW-002 | Max in-flight | 32 chunks | — | App B.4 | 004 |
| PROT-FLOW-003 | Window increase on clean ACK | +2 chunks/RTT | — | App B.4 | 004 |
| PROT-FLOW-004 | Window decrease on NACK | halve | — | App B.4 | 004 |
| PROT-FLOW-005 | Keepalive ping interval | 15 s | — | App B.4 | 004 |
| PROT-FLOW-006 | Reconnect timeout | 30 s total, 3 attempts | — | App B.4 | 005 |

### 3.5 Bounds (PROT-BOUNDS)

| ID | Parameter | Value | PRD Source | Phase |
|----|-----------|-------|------------|-------|
| PROT-BOUNDS-001 | Max file size | 1 TiB | App C.6 | 004 |
| PROT-BOUNDS-002 | Max chunk size | 4 MiB | App C.6 | 004 |
| PROT-BOUNDS-003 | Min chunk size | 64 KiB | App C.6 | 004 |
| PROT-BOUNDS-004 | Max chunks per file | 16,777,216 | App C.6 | 004 |
| PROT-BOUNDS-005 | Session salt length | 128 bits | App C.6 | 006 |
| PROT-BOUNDS-006 | Nonce length | 96 bits (12 bytes) | App C.6 | 006 |

---

## 4. State Machine Requirements

### 4.1 Sender States (SM-SENDER)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| SM-SENDER-001 | States MUST be: DRAFT → SHARE_CREATED → WAITING_REQUEST → APPROVING → WAITING_SAS → TRANSFERRING → COMPLETE. | App A.1 | 003, 004 |
| SM-SENDER-002 | FAILED is reachable from any state except DRAFT. | App A.1 | 003, 004 |
| SM-SENDER-003 | RECONNECTING → RESYNC → TRANSFERRING path MUST exist from TRANSFERRING. | App A.1 | 005 |
| SM-SENDER-004 | Persisted states (survive refresh): SHARE_CREATED, WAITING_REQUEST, TRANSFERRING (with resume map), COMPLETE. | App A.1 | 005 |

### 4.2 Receiver States (SM-RECEIVER)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| SM-RECEIVER-001 | States MUST be: IDLE → JOINING → WAITING_APPROVAL → WAITING_SAS → TRANSFERRING → COMPLETE. | App A.2 | 003, 004 |
| SM-RECEIVER-002 | REJECTED is reachable from WAITING_APPROVAL if sender rejects. | App A.2 | 003 |
| SM-RECEIVER-003 | FAILED is reachable from any active state. | App A.2 | 003, 004 |
| SM-RECEIVER-004 | RECONNECTING → RESYNC → TRANSFERRING path MUST exist from TRANSFERRING. | App A.2 | 005 |

### 4.3 Reconnect Sub-Machine (SM-RECONNECT)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| SM-RECONNECT-001 | On connection loss: TRANSFERRING → RECONNECTING → ICE restart → RESYNC → TRANSFERRING. | App A.3 | 005 |
| SM-RECONNECT-002 | RESYNC: sender sends `resume_offer` with last-acked-range; receiver replies `resume_accept` with its range map. | App A.3 | 005 |
| SM-RECONNECT-003 | If reconnect fails after 3 attempts + 30s total → FAILED. | App A.3 | 005 |

---

## 5. Browser & Platform Requirements

### 5.1 Browser Support (PLAT-BROWSER)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| PLAT-BROWSER-001 | Chrome/Edge latest 2 versions: full support (production-recommended). | App D | 007 |
| PLAT-BROWSER-002 | Firefox latest 2 versions: supported (no FSAPI; resume = session only; no folder pick). | App D | 007 |
| PLAT-BROWSER-003 | Safari latest: best-effort (backgrounding kills transfer; no FSAPI; ~2 GB max tested). | App D | 007 |
| PLAT-BROWSER-004 | Mobile browsers: best-effort; storage may be purged under memory pressure. | §8.2 | 007 |
| PLAT-BROWSER-005 | IE, Legacy Edge, Opera Mini: not supported. | App D | 007 |
| PLAT-BROWSER-006 | Safari-specific limitations MUST be documented in user-facing help center. | §9 | 007 |
| PLAT-BROWSER-007 | Safari limitations MUST be surfaced to user BEFORE transfer begins. | App D | 007 |

### 5.2 ICE/STUN Configuration (PLAT-ICE)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| PLAT-ICE-001 | STUN only. No TURN servers configured. | §5.1 | 004 |
| PLAT-ICE-002 | ICE candidate gathering: collect all host and server-reflexive candidates. | §5.1 | 004 |
| PLAT-ICE-003 | Do NOT filter by IP prefix at browser layer (mDNS obfuscation makes it unreliable). | §5.1 | 004 |
| PLAT-ICE-004 | Set `iceTransportPolicy: "all"` for normal mode. | §5.1 | 004 |
| PLAT-ICE-005 | If all candidate pairs fail, transfer MUST fail with user-facing diagnostic. | §5.1 | 004 |

### 5.3 Data Channel Configuration (PLAT-DATA)

| ID | Requirement | PRD Source | Phase |
|----|-------------|------------|-------|
| PLAT-DATA-001 | One data channel per transfer session. | §5.2 | 004 |
| PLAT-DATA-002 | Channel config: `label: "transfer"`, `ordered: true`, `maxRetransmits: undefined` (null = reliable), `protocol: "p2p-transfer-v1"`. | §5.2 | 004 |

---

## 6. Version Staging Requirements

### 6.1 v1 Requirements (Production-Valid)

| ID | Capability | Included |
|----|------------|----------|
| VER-V1-001 | WebRTC direct transfer + OIDC + approval + SAS | ✅ |
| VER-V1-002 | Whole-file SHA-256 integrity | ✅ |
| VER-V1-003 | Resume within session | ✅ |
| VER-V1-004 | Resume across refresh (IndexedDB + FSAPI) | Required by tier per PRD §8.2 |
| VER-V1-005 | Tailnet Mode UI + pre-flight (FR-TAILNET-001..004) | ✅ |
| VER-V1-006 | App-layer E2EE | ❌ |
| VER-V1-007 | Companion agent / Tailnet Direct (FR-TAILNET-006) | ❌ |

### 6.2 v1.5 Requirements (Hardening)

| ID | Capability | Included |
|----|------------|----------|
| VER-V15-001 | App-layer E2EE (ECDH + AES-GCM per chunk) | ✅ |
| VER-V15-002 | AAD-authenticated chunk headers | ✅ |
| VER-V15-003 | Resume across refresh including encrypted transfers, per PRD §8.2 | ✅ |
| VER-V15-004 | Companion agent / Tailnet Direct | ❌ |

---

## 7. Traceability Matrix

### Sprint Phase → Requirement Mapping

| Phase | Requirements Covered |
|-------|---------------------|
| 001 — Research & Program Definition | All (decomposition, threat modeling, planning) |
| 002 — Platform Foundations & Signaling | FR-SIG-001..016, PROT-SIG-001..011, NFR-OPS-001..005, NFR-SEC-003 |
| 003 — Identity, Approval & Share Lifecycle | FR-SHARE-001..008, FR-AUTH-001..004, FR-APPROVE-001..004, FR-SAS-001..006, SM-SENDER-001..002, SM-RECEIVER-001..003, NFR-SEC-007 |
| 004 — Direct WebRTC Data Plane MVP | FR-TRANSFER-001..010, FR-TAILNET-005, PROT-FRAME-001..008, PROT-TYPE-001..008, PROT-TYPE-011..012, SM-SENDER-001..002, SM-RECEIVER-001, SM-RECEIVER-003, PROT-FLOW-001..005, PROT-BOUNDS-001..004, PLAT-ICE-001..005, PLAT-DATA-001..002, NFR-PERF-001..002 |
| 005 — Resumability & Reliability | FR-RESUME-001..016, SM-SENDER-003..004, SM-RECEIVER-004, SM-RECONNECT-001..003, PROT-TYPE-009..010, PROT-FLOW-006, NFR-REL-001..005 |
| 006 — Security Hardening (E2EE v1.5) | FR-E2EE-001..013, PROT-BOUNDS-005..006, NFR-SEC-005..006 |
| 007 — UX, Diagnostics & Browser Support | FR-UX-001..011, FR-TAILNET-001..004, PLAT-BROWSER-001..007, NFR-PERF-001, NFR-PERF-003..004 |
| 008 — SvelteKit Add-on & Release | FR-ADDON-001..004, FR-TAILNET-006 |
| All implementation phases | NFR-SEC-001..002, NFR-SEC-004 |

### Release gate → Requirement mapping

| Gate | Scope checked |
|------|---------------|
| [v1.0 release gate after Sprint 9](SPRINT-PLAN.md#v10-release-gate-between-sprint-9-and-sprint-10) | VER-V1-001..007, FR-UX-001..005, FR-TAILNET-001..004, PLAT-BROWSER-001..007 |
| [v1.5 release in Sprint 13](SPRINT-PLAN.md#sprint-13--sveltekit-add-on--release-readiness-phase-008) | VER-V15-001..004 plus regression checks for the retained v1 scope |

---

## 8. Open Questions (Deferred)

The following items from PRD §14 remain open and are **not** requirements until resolved:

1. **Self-hosted DERP for Tailnet Mode** — *policy settled by Constitution 1.1.0:* RavenGate ships, configures, and operates no DERP endpoint. Residual question: whether to document a user-side self-hosted DERP configuration path in the help center, and whether doing so changes the §6.2 disclosure wording.
2. Companion agent scope for v2 — IPC protocol definition required.
3. Multi-party transfer — different approval/SAS flow needed.
4. iOS Safari transfer size limit — empirical testing required.
5. Ordered vs unordered data channel — revisit after performance profiling.
6. ECDH public key exchange message type — confirm data-channel placement is acceptable.

---

## Notes

- Requirements use RFC 2119 keyword conventions (MUST, MUST NOT, SHOULD, MAY).
- "Phase" column indicates the sprint phase where the requirement is primarily implemented.
- Requirements marked for Phase 001 are meta-requirements (decomposition, threat modeling) resolved by this document and the constitution.
- This document is the authoritative requirements source for `/speckit-specify`, `/speckit-plan`, and `/speckit-tasks` workflows.
