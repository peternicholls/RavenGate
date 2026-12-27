# Tasks · Invite-only beta

[Specification](spec.md) · [Plan](plan.md) · [Design](data-model.md) · [Validation](quickstart.md)

## Setup

- [X] T001 Check branch, governing constraints and carry-forwards in `Devdocs/Phase002/reviews.md` and `.specify/memory/constitution.md`.
- [X] T002 Specify local and hosted scope, negative cases and the selected-tester boundary in `specs/003-beta-launch/spec.md`.

## Foundation

- [X] T003 Document grant and state interfaces in `specs/003-beta-launch/contracts/` and data lifetimes in `specs/003-beta-launch/data-model.md`.
- [X] T004 [P] Select the concrete pre-rendered deployment in `frontend/vite.config.ts` and protect test-only routes.
- [X] T005 [P] Isolate the synthetic issuer, inbox, database and browser origin in `deploy/local/`.

## US1 · Register and sign in

Test two verified accounts, an unverified case, an expired sign-in, logout and an uninvited address independently of share creation.

- [X] T006 [P] [US1] Bind a verified issuer and subject to an eligible email for at most eight hours in `backend/app/Identity/` with tests in `backend/tests/`.
- [X] T007 [P] [US1] Build accessible public, sign-in, support and privacy routes in `frontend/src/routes/`.
- [X] T008 [US1] Connect account state and CSRF-safe operations through `frontend/src/lib/account.ts`.
- [X] T009 [US1] Exercise a real local verification message and return through `frontend/beta/`.
- [X] T010 [US1] Prepare the managed email, Apple and Google configuration in `deploy/identity-managed/`.

## US2 · Approve one recipient

Test invitation reuse, refusal and one winning approval with independent sessions.

- [X] T011 [P] [US2] Scope each 15-minute grant to one role, login and share in `backend/app/Signaling/SessionPrincipalVerifier.php`.
- [X] T012 [P] [US2] Parse private link fragments and discard invalid input in `frontend/src/lib/workspace/invite.ts`.
- [X] T013 [US2] Enforce 24-hour expiry, ten active shares, fifty creations per hour, encrypted identity display and terminal actions in `backend/app/Signaling/` and `backend/routes/beta.php`.
- [X] T014 [US2] Require verified identity and sender choice in the workspace under `frontend/src/routes/app/`.

## US3 · Verify the connection

Test refusal before two confirmations, fresh codes after refresh and distinct attempt counting. A gated channel is the local 003 exit point. Verify file acceptance with 004 and 005.

- [X] T015 [P] [US3] Bind WebRTC negotiation, fingerprints and two-sided confirmation to one attempt in `frontend/src/lib/connect/`.
- [X] T016 [P] [US3] Test negative comparison, lock after three, explicit unlock, timeout, stale events and completion in `backend/tests/`.
- [X] T017 [US3] Join approval and out-of-band comparison in `frontend/src/routes/app/` without sending the comparison through the service.
- [X] T018 [US3] Rehearse approval, rejection, mismatch, reconnection and both confirmations in `frontend/beta/`.

## US4 · Operate the beta

Test from a fresh extraction with synthetic accounts. Reject a damaged package and restore an earlier one.

- [X] T019 [P] [US4] Implement deletion every 15 minutes including seven-day events in `backend/app/Console/Commands/BetaPrune.php` and test against expired and live records.
- [X] T020 [P] [US4] Add hosted templates and startup checks in `deploy/hosted/` and `scripts/`.
- [X] T021 [US4] Stage locked dependencies, actual migrations and built pages with integrity and rollback checks in `scripts/ci-local.sh` and `scripts/rehearse-local-package.sh`.
- [X] T022 [US4] Verify a clean install and document operations in `Devdocs/runbooks/beta-runtime.md`.

## Integration and evidence

- [X] T023 Rehearse signaling, rate limits and timing under `scripts/acceptance-local.sh` including operations. [Results](../../Devdocs/Beta/service-checks.md).
- [X] T024 Record independent security findings and their disposition in `Devdocs/Beta/`.
- [X] T025 Recheck the complete running beta, file integrity and recovery using `frontend/beta/` and document exact boundaries under `Devdocs/Beta/`. [Results](../../Devdocs/Beta/README.md).

## Dependencies and delivery

Complete setup and publish contracts first. T004 and T005 can proceed together. US1 is the first usable increment. The UI and service work for each story use separate files and can be tested independently, e.g. T006 with T007, T011 with T012, T015 with T016 and T019 with T020. Sequence the connected flows US1 → US2 → US3. The US4 operational rehearsal consumes the built application. Preserve the [004](../004-direct-transfer/tasks.md) and [005](../005-durable-recovery/tasks.md) phase exits before the final handoff. Hosted user acceptance remains outside this local test result.
