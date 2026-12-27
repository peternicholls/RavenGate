# Phase 006 — Application encryption

**Target** v1.5 · **Status** Planned after Phase 005 and the v1 gate

## User stories

1. **P1 — Encrypted handoff.** As two approved participants, I can select the v1.5 encryption mode, compare the short code and transfer files with independently authenticated chunks. Verify with two browsers, a multi-file manifest and an independent whole-file SHA-256 check.
2. **P1 — Reject tampering.** As a receiver, I can stop safely if a chunk or its placement changes. Test modified ciphertext, tag, nonce, header and stale session data. No unverified bytes become durable or complete.
3. **P1 — Recover safely.** As a returning participant, I can recover validated ranges after reconnect and renewed comparison. Test fresh keys and salt, revoked output permissions and a peer without v1.5 support.

## Requirements

- FR-E2EE-001..005 require ephemeral P-256, post-SAS exchange over the direct channel, WebCrypto derivation and the specified HKDF context.
- FR-E2EE-006..013 and PROT-BOUNDS-005..006 require AES-256-GCM, 52 bytes of AAD, the specified 16-byte random salt and 12-byte nonce, strict integer encodings and fail-closed verification. Optional CRC-32C is diagnostic only.
- NFR-SEC-001..002, 004..006, VER-V15-001..004 and NFR-REL-001..005 continue to apply. The server receives no key material, plaintext or file bytes. Use WebCrypto for all app cryptography and the pinned streaming SHA-256 exception only for file hashing.

## Acceptance and boundaries

- Both peers agree on a key only after current bilateral SAS confirmation. No public key, salt or key material appears in signaling, logs or persistent state.
- A chunk with a changed authenticated field or invalid tag is discarded before write or acknowledgement. Hash mismatch terminates the file and prevents manifest completion.
- Recovery uses current authentication and new SAS, new session keys and salt. Validate existing durable ranges using the Phase 005 contract.
- A peer without compatible support cannot silently receive an encrypted session as plaintext. The UI explains compatibility and requires a new explicit choice.
- v1 remains usable with DTLS and whole-file SHA-256. Companion agents, relay infrastructure and key escrow are excluded.

## Dependencies and decisions

The accepted Phase 005 transfer/recovery baseline and v1 gate precede implementation. Wire negotiation and nonce retransmission rules need the security review in [the contract](contracts/crypto.md). The v1.5 release also requires Phase 007 and 008 acceptance.
