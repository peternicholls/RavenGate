# Tasks — Durable recovery

Complete after Phase 004 verification. Each task includes automated tests
and evidence of the matching [specification](spec.md).

- [x] T005-01 Define versioned metadata, binding, range validation and bounded resume messages. D005-01/05.
- [x] T005-02 Implement IndexedDB repository, cleanup and unavailable/quota fallback. D005-01/07.
- [x] T005-03 Implement local output adapter, serial checkpoint batching and exclusive writer ownership. D005-02/06.
- [x] T005-04 Validate reopened output identity, permissions and committed chunk digests in bounded slices; restart untrusted files with notice. D005-02/03.
- [x] T005-05 Implement recovery state machine, bounded attempts/backoff/deadline and fresh trust-gate integration. D005-03/04.
- [x] T005-06 Exchange bounded resume maps, retransmit original offsets and deduplicate writes. D005-05.
- [x] T005-07 Restore UI lifecycle, file selection and output permissions safely. Test refresh at each state. D005-03/06.
- [x] T005-08 Add quota checks, session-only fallback, large memory warnings and user cancellation. D005-07.
- [x] T005-09 Add privacy-safe recovery diagnostics and local export. D005-08.
- [x] T005-10 Run real-browser interruption, modified-output, multi-tab, network-loss and final digest matrix; record limits. D005-01..08.
- [x] T005-11 Review security, data retention, resource bounds and v1 gate evidence. Reconcile remaining Phase 007 release-critical UX.

See [local evidence](evidence.md). The [recovery review](../../Devdocs/Beta/recovery-review.md) and [checklist review](../../Devdocs/Beta/checklist-review.md) record the local findings. Wider physical network, browser and owner checks remain open.
