# Phase 008 tasks

## Integration

- [ ] T008-01 Confirm public package name, version policy and API with the owner in `specs/008-addon-handover/contracts/addon.md`.
- [ ] T008-02 Extract typed transfer and signaling stores in `packages/sveltekit/src/lib/stores/` for FR-ADDON-001.
- [ ] T008-03 Package ShareCreate, ShareJoin, TransferProgress, SASConfirm and NetworkTest in `packages/sveltekit/src/lib/components/`.
- [ ] T008-04 Implement authenticated bounded SSE and poll adapters in `packages/sveltekit/src/lib/server/` for FR-ADDON-002..003.
- [ ] T008-05 Test SSR, authorization, cancellation, stream replacement, size limits and poll parity in `packages/sveltekit/tests/`.
- [ ] T008-06 Install the packed archive into a clean sample app under `examples/sveltekit-addon/` and run a two-browser handoff.
- [ ] T008-07 Scan source, comments, docs and packed contents for tracking parameters in `packages/sveltekit/tests/` for FR-ADDON-004.

## Release

- [ ] T008-08 Run the target host capacity, TLS, migration and rollback rehearsals using `deploy/` and `Devdocs/runbooks/`.
- [ ] T008-09 Collect security, performance, recovery, accessibility and browser evidence in `Devdocs/Phase008/evidence/` for VER-V15-001..004 and retained v1 scope.
- [ ] T008-10 Write incident, support and recovery playbooks and ownership matrix in `Devdocs/runbooks/`.
- [ ] T008-11 Set service objectives and rehearse alert thresholds in `Devdocs/Phase008/evidence/` using privacy-safe observations.
- [ ] T008-12 Record PRD §14 decisions and deferrals in `Devdocs/Phase008/reviews.md` for FR-TAILNET-006.
- [ ] T008-13 Record owner release decision and prioritised post-launch backlog in `Devdocs/Phase008/reviews.md`.
