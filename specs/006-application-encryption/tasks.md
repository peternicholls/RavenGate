# Phase 006 tasks

Dependencies: Phase 005 acceptance, v1 gate, then security review. All unchecked items are planned work.

## Foundation

- [ ] T006-01 Review PRD §7 and Appendix C against the [crypto contract](contracts/crypto.md). Resolve encodings, version negotiation, retransmission and the nonce collision bound in `specs/006-application-encryption/contracts/crypto.md`.
- [ ] T006-02 Create interoperability fixtures and negative cases in `frontend/tests/transfer/crypto/` for FR-E2EE-001..013 and PROT-BOUNDS-005..006.

## Key agreement

- [ ] T006-03 Implement ephemeral P-256 and post-SAS channel exchange in `frontend/src/lib/transfer/crypto/` for FR-E2EE-001..003, 005.
- [ ] T006-04 Implement HKDF context binding, salt generation and lifecycle cleanup in the same directory for FR-E2EE-004, 009..012.
- [ ] T006-05 Test wrong peer, share, ordering, version and premature exchange in `frontend/tests/transfer/crypto/`.

## Chunk protection

- [ ] T006-06 Implement big-endian counters, nonce derivation and byte-exact AAD using WebCrypto in `frontend/src/lib/transfer/crypto/` for FR-E2EE-006..008, 011, 013.
- [ ] T006-07 Integrate authenticated writes, retransmission rules and fail-closed errors in `frontend/src/lib/transfer/`.
- [ ] T006-08 Test changed header fields, tag, ciphertext, nonce, stale context and repeat frames in `frontend/tests/transfer/crypto/`.
- [ ] T006-09 Verify fresh contexts and durable range recovery after reconnect in `frontend/beta/`.

## Acceptance

- [ ] T006-10 Inspect synthetic network and log evidence in `Devdocs/Phase006/evidence/` for NFR-SEC-005..006 and no server key exposure.
- [ ] T006-11 Measure browser interoperability, performance and cancellation in `Devdocs/Phase006/evidence/`; record missing matrix cells.
- [ ] T006-12 Record independent security review and disposition in `Devdocs/Phase006/reviews.md`. Record the owner decision for VER-V15-001..004 before release.
