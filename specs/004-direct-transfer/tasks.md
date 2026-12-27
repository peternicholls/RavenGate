# Tasks — Direct transfer

Dependencies run in order after Phase 003. Each task requires tests and a
review of the matching [specification](spec.md).

- [x] T004-01 Confirm Phase 003 verified-channel API and F2 synthetic probe; record negotiated sizes and limitations. D004-01, D004-03.
- [x] T004-02 Implement strict header, types, uint64, JSON and frame size validation with PRD byte vectors and negative tests. D004-03.
- [x] T004-03 Implement serial fragmentation/reassembly and backpressure with split-header, split-payload and disconnect tests. D004-03/04.
- [x] T004-04 Validate manifests, safe filenames, limits, empty files and exact offsets. Test hostile names, unsafe integers and overflow. D004-02.
- [x] T004-05 Integrate pinned streaming SHA-256 worker, cancellation and known-answer/OpenSSL cross-checks. D004-05.
- [x] T004-06 Implement bounded sender window, sparse ACK splitting, NACK, retry timeout and duplicate handling. Test loss, stale ACKs and rate changes. D004-04.
- [x] T004-07 Implement receiver output adapter, validation, per-file verification and failure cleanup. Test tampering, cancellation and incomplete files. D004-05/06.
- [x] T004-08 Connect current trust gate, manifest acceptance, keepalive and whole-manifest attestation. Test stale channel, rejection and duplicate completion. D004-01/06.
- [x] T004-09 Expose per-file progress and terminal state to the website. Test large-file responsiveness, error and cancel UX. D004-07.
- [x] T004-10 Run two-way real-browser synthetic transfers and bounded-memory measurements; record F1/F2 limits and remaining browser cells. D004-01..07.
- [x] T004-11 Review security and reconcile PRD/requirements, changelog and phase evidence before Phase 005 product work.
- [x] T004-12 Coordinate [controller interface](contracts/controller.md) with the website, including rate cap, per-file progress, ETA and bounded local diagnostics. FR-UX-006..011.

See [local evidence](evidence.md). Browser and physical-network coverage limits remain open for the v1 release gate.
