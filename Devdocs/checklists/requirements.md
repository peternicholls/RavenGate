# RavenGate Requirements Quality Checklist

**Purpose**: Verify that feature specifications and implementation plans comply with the project constitution and requirements.
**Created**: 2026-12-21
**Applies to**: All feature specs, plans, and tasks generated via speckit workflow
**Constitution**: `/.specify/memory/constitution.md`
**Requirements**: `/Devdocs/REQUIREMENTS.md`

**Owner Check**: This checklist is maintained by the project owner as a requirements-quality check. Mark an item `[x]` when the owner confirms the criterion is satisfied.

---

## Constitution Compliance

- [ ] CHK001 Feature does not introduce any TURN relay, DERP endpoint, or server-side file byte relay that RavenGate operates, ships, or configures (Constitution Principle I)
- [ ] CHK002 Feature respects the trust-gate ordering: OIDC → Approval → SAS → Integrity (Constitution Principle II)
- [ ] CHK003 Feature does not store file bytes on any server (Constitution Principle IV)
- [ ] CHK004 Feature does not store file bytes in IndexedDB (Constitution Principle V)
- [ ] CHK005 Feature uses WebCrypto for E2EE/key operations and the pinned streaming SHA-256 exception for whole-file integrity; no app-authored/forked crypto primitive (Constitution 1.3.0)
- [ ] CHK006 Feature does not include tracking parameters (utm_source, oai_citation, etc.) in any URLs

## Security Requirements

- [ ] CHK007 All signaling operates over HTTPS/WSS only
- [ ] CHK008 Server never sees file bytes, decryption keys, or ECDH public keys
- [ ] CHK009 Logging redacts keys, plaintext, and sensitive crypto internals
- [ ] CHK010 Audit logs contain no file content (event + timestamp + share_id hash only)
- [ ] CHK011 Rate limits are implemented per PRD §10 specifications
- [ ] CHK012 A failed attempt terminates immediately. Count once across both peers and lock on the third distinct failed comparison. Test sender unlock, regeneration and expiry.

## Protocol Compliance

- [ ] CHK013 Signaling messages use canonical JSON envelope (type, version, msg_id, timestamp, share_id, payload)
- [ ] CHK014 Data channel frames use 32-byte common header with big-endian integers
- [ ] CHK015 Chunk frames include 68-byte total header (common + extension)
- [ ] CHK016 Maximum frame size enforced at 4 MiB + 68 bytes (max chunk size + chunk frame header)
- [ ] CHK017 ACK payloads use sparse range format and do not repeat file_id
- [ ] CHK018 Frame types and payloads match PRD Appendix B.2, including manifest rejection and per-file hash mismatch. The share closes only when every file in the accepted manifest verifies.

## E2EE Requirements (v1.5+ only)

- [ ] CHK019 ECDH uses P-256 via crypto.subtle.generateKey
- [ ] CHK020 Key derivation uses HKDF-SHA-256 with context binding to share_id and DTLS fingerprints
- [ ] CHK021 SAS confirmation completes BEFORE ECDH key exchange frame is sent
- [ ] CHK022 AAD covers bytes 0–51 of chunk frame (common header + payload_len + crc32c + nonce)
- [ ] CHK023 Nonce derivation uses HMAC-SHA256 with session_salt, domain separator, file_id_be64, chunk_index_be64
- [ ] CHK024 Session salt is 128 bits from crypto.getRandomValues; regenerated per session
- [ ] CHK025 Decryption fails and chunk is discarded if authentication tag does not verify

## Storage & Resumability

- [ ] CHK026 Transfer manifest persisted in IndexedDB
- [ ] CHK027 Chunk range map persisted in IndexedDB (sparse range list)
- [ ] CHK028 File bytes written via File System Access API where available
- [ ] CHK029 Graceful degradation when IndexedDB unavailable (session-only resume, user informed)
- [ ] CHK030 Storage quota checked before transfer; warning if < 110% of manifest total
- [ ] CHK031 Warning shown if file > 500 MB and FSAPI unavailable

## Browser Support

- [ ] CHK032 Feature works in Chrome/Edge latest 2 (production-recommended tier)
- [ ] CHK033 Feature degrades gracefully in Firefox (no FSAPI)
- [ ] CHK034 Safari limitations surfaced to user BEFORE transfer begins
- [ ] CHK035 No promises made about mobile resume across browser kills

## UX Requirements

- [ ] CHK036 ICE failure shows plain-language diagnostic (no raw error codes)
- [ ] CHK037 No relay fallback offered in failure UX
- [ ] CHK038 No-TURN policy disclosure present on share creation page
- [ ] CHK039 SHA-256 computation runs in Web Worker (UI thread stays responsive)
- [ ] CHK040 Multi-file transfers show per-file progress bars

## Signaling Transport

- [ ] CHK041 SSE stream lifetime capped at 25–55 seconds (randomized)
- [ ] CHK042 Max one SSE stream per user/share; replacement sends {type:"replaced"} event
- [ ] CHK043 Long-poll fallback available with identical message contract
- [ ] CHK044 The complete UTF-8 JSON envelope fits within 8 KiB, each serialized ICE object fits within 512 bytes, and clients split ICE batches by both byte size and the 20-candidate limit
- [ ] CHK045 Oversized messages rejected with HTTP 413

## State Machine

- [ ] CHK046 Sender states follow canonical sequence (DRAFT → ... → COMPLETE)
- [ ] CHK047 Receiver states follow canonical sequence (IDLE → ... → COMPLETE)
- [ ] CHK048 Reconnect sub-machine: 3 attempts max, 30s total timeout
- [ ] CHK049 Persisted states survive page refresh on the production-recommended tier (Chrome/Edge); other tiers follow the documented best-effort limits in PRD Appendix D

## Technology Constraints

- [ ] CHK050 Control plane deployable on shared PHP hosting (no daemons)
- [ ] CHK051 SSE and long-poll implementations have identical message contracts
- [ ] CHK052 TypeScript strict mode; protocol constants in single source-of-truth module
- [ ] CHK053 No dead code paths for relay/TURN fallback

## Tailnet Mode

- [ ] CHK054 Tailnet Mode is strictly opt-in and off by default (FR-TAILNET-001)
- [ ] CHK055 Mandatory PRD §6.2 DERP disclosure is shown to both parties before the transfer begins (FR-TAILNET-002)
- [ ] CHK056 No UI copy claims Tailnet Mode guarantees a direct path or the absence of DERP relay (FR-TAILNET-003)
- [ ] CHK057 Tailnet Mode does not change `iceTransportPolicy`, and no ICE candidate filtering by IP prefix exists (FR-TAILNET-005)
- [ ] CHK058 No companion agent or Tailnet Direct code path exists in v1 or v1.5 (FR-TAILNET-006)

## Refresh-Resume Trust Gate

- [ ] CHK059 Sender approval carries over from persisted share state; the sender is not re-prompted after refresh (FR-RESUME-013)
- [ ] CHK060 SAS is re-derived and re-confirmed against the post-refresh DTLS fingerprints; the pre-refresh confirmation is not reused (FR-RESUME-014)
- [ ] CHK061 Resume fails closed with a user-facing diagnostic if any trust gate cannot be re-established (FR-RESUME-015)
- [ ] CHK062 No code path allows resumed bytes to flow without a current SAS confirmation (Constitution Principle II)
- [ ] CHK063 Refresh recovery only skips validated durable ranges. Tests interrupt transfer before and after checkpoint persistence and verify safe restart when the matching partial output cannot be reopened (FR-RESUME-016).
- [ ] CHK064 The ICE failure screen links to a working `/test-network` page at the v1.0 gate (FR-UX-001..003).

---

## Notes

- Mark items `[x]` only after the owner confirms the criterion is satisfied
- Items CHK019–CHK025 apply only to v1.5+ (E2EE) features; skip for v1 features
- Items CHK054–CHK058 apply to any feature touching Tailnet Mode. CHK059–CHK063 apply to any resume/refresh work
- Speckit checks the feature checklist directory. Check this project checklist separately using the Sprint 1 applicability register. A feature checklist pass grants no release approval.
- Add comments or findings inline
- Link to relevant requirement IDs from `/Devdocs/REQUIREMENTS.md`