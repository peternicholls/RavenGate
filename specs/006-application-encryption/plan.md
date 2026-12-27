# Implementation plan — Application encryption

[Specification](spec.md) · [Crypto contract](contracts/crypto.md)

## Design

Add an isolated WebCrypto adapter under `frontend/src/lib/transfer/crypto/` to the Phase 004 engine. The connection controller supplies current verified peer fingerprints in sender/receiver order and the share identity. The adapter owns ephemeral keys, session salt and counters. Control framing remains plaintext over the verified DTLS channel. No cryptographic material is sent to Laravel or included in diagnostics.

Use a bounded asynchronous processing queue and preserve the logical frame contract and ordered transport fragmentation. Authenticate bytes 0–51 exactly as transmitted. Commit received bytes only after successful authentication. On reconnect, destroy the old crypto context and establish a fresh context after renewed SAS; durable checkpoint data remains local and must pass Phase 005 validation.

## Constitution and dependencies

Phase 005 is the accepted prerequisite. Principles I–V and the WebCrypto restriction remain binding. A security reviewer checks the specified key schedule, encoding, retransmission, collision bounds and fail-closed paths before release. Record interoperability and performance evidence, including gaps in browser coverage.

## Validation

Run standard WebCrypto vectors where applicable and deterministic interoperability fixtures for encoding and derivation. Test corrupted tags, each AAD field, malformed key material, wrong role/order/share and stale context. Test valid multichunk transfers, retransmission, reconnect and refresh across the browser matrix. Inspect network traffic and logs for key disclosure. Measure CPU, memory, latency and throughput against v1 with synthetic files.

## Release boundary

Implementation awaits the v1 gate and accepted Phase 005. Phase 006 does not alone authorize a v1.5 release.

## Requirement trace

| Source | Tasks and acceptance |
|---|---|
| FR-E2EE-001..005 | T006-01..05: post-SAS P-256 exchange and exact HKDF context vectors |
| FR-E2EE-006..008, 011, 013 | T006-06..08: byte-exact AAD, nonce encoding, authentication failure and CRC handling |
| FR-E2EE-009..010, 012; PROT-BOUNDS-005..006 | T006-04/06/09/10: fresh salt, nonce bounds, key isolation and no server exposure |
| NFR-SEC-005..006 | T006-02/06/10/11/12: WebCrypto only, sanitized evidence and independent review |
| NFR-SEC-001..002, 004; VER-V15-001..004; NFR-REL-001..005 | T006-09..12: direct path, fresh trust and encrypted recovery with no agent |
