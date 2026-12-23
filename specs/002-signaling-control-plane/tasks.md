# Tasks: Signaling Control Plane

**Input**: Design documents from `specs/002-signaling-control-plane/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required, because the specification sets measurable acceptance outcomes. Write each story's tests first and confirm that they fail for the expected reason.

**Format**: `[P]` marks work in separate files with no unfinished dependency. It does not assume more than one person. `[US1]` to `[US5]` link tasks to user stories.

**Backlog**: Each phase names the accepted backlog rows it delivers.

## Phase 1: Setup

**Purpose**: Create the shared constants and the environments that acceptance needs.

- [ ] T001 Create `shared/signaling-protocol.json` with every message type, control, refusal category, limit and timing from `contracts/` and `research.md`
- [ ] T002 [P] Create `backend/config/signaling.php`, loading the shared file and environment settings for workers `W`, reserve `R` and test principals. Mount `shared/` read-only at `/var/www/shared` in `backend/compose.yaml` so the existing development container still starts
- [ ] T003 [P] Create `frontend/src/lib/signaling/protocol.ts` with strict types and constants read from `shared/signaling-protocol.json`, and allow that folder in `frontend/vite.config.ts`
- [ ] T004 [P] Create `backend/Dockerfile.acceptance` with PHP 8.4 FPM, `pdo_mysql`, locked Composer dependencies and `shared/`, using the repository root as the build context
- [ ] T005 [P] Create `backend/docker/acceptance/php-fpm.conf` and `backend/docker/acceptance/php.ini` with 8 static workers, 60-second limits, access logging off and debug output off
- [ ] T006 [P] Create `backend/docker/acceptance/nginx.conf` with HTTPS on 8443, a refusing HTTP port on 8880, streaming without buffering, page requests passed to the Vite development server on this computer, and the restricted log settings in research R13
- [ ] T007 Create `backend/compose.acceptance.yaml` with nginx, PHP-FPM and MariaDB 11.8 on local ports only, with general and slow query logs off (depends on T004–T006)
- [ ] T008 Create `scripts/acceptance-local.sh` with `up`, `down`, `test`, `soak` and `load`, starting the Vite server with the test page enabled, generating the test certificate and principal key under the ignored `.artifacts/acceptance/`, and removing only its own resources (depends on T007)
- [ ] T009 [P] Add `@playwright/test` to `frontend/package.json` and create `frontend/playwright.config.ts` for Chrome and Firefox against `https://localhost:8443`
- [ ] T010 Update `scripts/ci-local.sh` to include `shared/` in the artifact

**Checkpoint**: The acceptance environment starts, `/up` responds over HTTPS and the existing local checks pass.

---

## Phase 2: Foundation

**Purpose**: Build the storage, access checks and shared rules that every story uses. Delivers most of S2-D1.

### Tests

- [ ] T011 [P] Write `backend/tests/Unit/Signaling/ProtocolParityTest.php` to check the shared constants against `contracts/` values and fixed constitution limits
- [ ] T012 [P] Write `backend/tests/Feature/Signaling/PrincipalTest.php` for missing, expired, wrong-share and wrong-role principals, and refusal to start with test principals in production (FR-002, FR-005)
- [ ] T013 [P] Write `backend/tests/Feature/Signaling/TransportSecurityTest.php` for unencrypted requests and untrusted forwarding headers (FR-006)
- [ ] T014 [P] Write `backend/tests/Unit/Signaling/RedactionTest.php` with marked values in messages, headers and database exceptions (FR-031)
- [ ] T015 [P] Create `backend/tests/Concurrency/ConcurrencyTestCase.php` to start separate PHP processes at one barrier against the MariaDB acceptance database, and refuse any database not marked disposable

### Implementation

- [ ] T016 Create migrations in `backend/database/migrations/` for all tables, keys and indexes in `data-model.md`, each with a working rollback (FR-004)
- [ ] T017 [P] Create the models in `backend/app/Models/Signaling/`, with fixed lists for statuses and end reasons
- [ ] T018 [P] Create `backend/app/Signaling/Clock.php` and `backend/app/Signaling/ProtectedHash.php` for controllable UTC time and keyed hashes
- [ ] T019 [P] Create `backend/app/Signaling/Refusal.php` with the categories, statuses and response format in `contracts/http-api.md` (FR-022)
- [ ] T020 [P] Create `backend/app/Signaling/EventLogger.php` and update `backend/config/logging.php` and `backend/bootstrap/app.php` so that logs use allowed fields and exceptions are recorded by class only (FR-031)
- [ ] T021 Create `backend/app/Signaling/Principal.php`, `backend/app/Signaling/PrincipalVerifier.php` and `backend/app/Signaling/TestPrincipalVerifier.php` following `contracts/principal.md` (FR-002, FR-005)
- [ ] T022 Create middleware in `backend/app/Http/Middleware/` for encryption, the 8,192-byte body limit and principal checks, in the contract's order (FR-006, FR-018)
- [ ] T023 Create `backend/app/Signaling/ShareTransaction.php` with the planned lock order, the two-step rules in `data-model.md`, and up to three deadlock retries (FR-029, FR-041)
- [ ] T024 Create `backend/app/Signaling/ConfigurationCheck.php` and `backend/app/Console/Commands/SignalCheck.php`, and call the check during application start and from `backend/docker/acceptance/entrypoint.sh` (FR-005, FR-034)
- [ ] T025 Create `backend/routes/signaling.php` with the four signaling routes, without cookies or web sessions, and register it in `backend/bootstrap/app.php`. In the same change, make `scripts/ci-local.sh` compare all routes with `specs/002-signaling-control-plane/contracts/endpoints.json` (FR-039)

**Checkpoint**: Foundation tests and the route check pass. Requests without a valid principal or encryption are refused.

---

## Phase 3: User Story 1 — Exchange setup messages (P1) 🎯 First demonstration

**Goal**: Two test principals complete the full message sequence. Delivers S2-D1 and the basic parts of S2-D2 and S2-D3.

**Independent test**: Run every message type in all four stream and polling pairs and confirm that only the intended recipient receives it.

### Tests

- [ ] T026 [P] [US1] Write `backend/tests/Feature/Signaling/ExchangeTest.php` for every type, direction and payload in `contracts/messages.md`, including completion reports that are early, stale, repeated, from the wrong sender, or sent after both confirmations with no active transfer. A repeated report with a new `msg_id` must return `duplicate: true` after the gate has closed. Check that `signal:test-transfer` refuses to run outside test environments (FR-001, FR-046)
- [ ] T027 [P] [US1] Write `backend/tests/Feature/Signaling/ApprovalTest.php` for approval, rejection, superseded requests, a refused second approval that leaves an unfinished first pair undisturbed, unapproved access, a join while the sender is away, and rejection learned both during and after a held request (FR-003)
- [ ] T028 [P] [US1] Write `backend/tests/Concurrency/Signaling/ApprovalRaceTest.php` to approve two receivers together and admit exactly one (FR-003)
- [ ] T029 [P] [US1] Write `frontend/tests/signaling/client.spec.ts` for sending, stream parsing across split data chunks, and polling
- [ ] T030 [P] [US1] Write `frontend/e2e/exchange.spec.ts` for the full sequence in stream–stream, stream–poll, poll–stream and poll–poll pairs, using `signal:test-transfer` to allow the completion report (SC-001)

### Implementation

- [ ] T031 [US1] Create `backend/app/Signaling/Envelope.php` to validate the six required fields and each payload, and keep the original JSON text (FR-016, FR-017)
- [ ] T032 [US1] Create `backend/app/Signaling/Journal.php` and `backend/app/Signaling/SessionState.php` to assign positions, store for one recipient session with `previous_position` and `negotiation`, read in order, start each session with `state`, and report ended sessions (FR-004, FR-015)
- [ ] T033 [US1] Create `backend/app/Signaling/ShareLifecycle.php` for creating, joining, approving, rejecting and superseding, with one approved receiver (FR-003)
- [ ] T034 [US1] Create `backend/app/Signaling/MessageHandler.php` to route each type by role and state, check the negotiation number, and store in one transaction. Create `backend/app/Signaling/TransferGate.php`, closed by default, and the test-only `backend/app/Console/Commands/SignalTestTransfer.php` (FR-001, FR-003, FR-023, FR-046)
- [ ] T035 [US1] Create `backend/app/Http/Controllers/Signaling/MessageController.php` to respond only after commit (FR-043)
- [ ] T036 [P] [US1] Create `backend/app/Http/Controllers/Signaling/StreamController.php` to deliver items with `previous_position`, stop at principal expiry and close after a random 25–55 seconds (FR-002, FR-008, FR-009, FR-015)
- [ ] T037 [P] [US1] Create `backend/app/Http/Controllers/Signaling/PollController.php` to wait up to 8 seconds, stop at principal expiry and return at most 50 items in the same format (FR-002, FR-008, FR-015)
- [ ] T038 [P] [US1] Create `frontend/src/lib/signaling/send.ts` and `frontend/src/lib/signaling/errors.ts` for messages and typed refusals
- [ ] T039 [P] [US1] Create `frontend/src/lib/signaling/stream.ts` and `frontend/src/lib/signaling/poll.ts` using `fetch`
- [ ] T040 [US1] Create `frontend/src/lib/signaling/client.ts` with one interface for both methods (FR-008)
- [ ] T041 [US1] Create the test page in `frontend/src/routes/dev/signaling/` and add a check to `scripts/ci-local.sh` that production builds exclude it

**Checkpoint**: US1 tests pass and the exchange can be demonstrated locally.

---

## Phase 4: User Story 2 — Survive interruptions (P1)

**Goal**: Reconnects, tabs and lost peers do not lose or repeat messages. Delivers S2-D2, S2-D3 and part of S3-D2.

**Independent test**: Force closures, drops, extra tabs, trimmed history and lost peers. Compare messages sent with messages applied.

### Tests

- [ ] T042 [P] [US2] Write `backend/tests/Feature/Signaling/ResumeTest.php` for old, absent and invalid positions, requested recovery, a refreshed page (including a sender that refreshes after sending an offer but before acknowledging anything), a position from an earlier session history trimmed for the other peer only, interleaved recipients, a stored item the service skipped, an expired message not yet removed, a drop straight after `resync`, and acknowledgements up to and beyond `sent_position` across reconnects (FR-014, FR-015, FR-044)
- [ ] T043 [P] [US2] Write `backend/tests/Feature/Signaling/PresenceTest.php` with a controlled clock for return within 2 minutes, every row of the departure table in `contracts/messages.md` for each reason, rejoining, and a refused message that must not undo a timeout or revive a session. Check each row of the contact table in `data-model.md`: more than 2 minutes of capacity refusals must keep the place, and more than 2 minutes of only malformed or denied requests must lose it, including a pending receiver that sends connection messages or joins again with a wrong code (FR-023). Advance the clock past principal expiry during an open stream and a waiting poll, and confirm that delivery stops until a valid principal is used (FR-002, FR-040–042)
- [ ] T044 [P] [US2] Write `backend/tests/Concurrency/Signaling/ConnectionRaceTest.php` for six simultaneous streams, stream against poll, an extra tab during setup, reconnect against timeout and approval, and both peers recovering together with exactly one new attempt and one offer (FR-011, FR-014, FR-041)
- [ ] T045 [P] [US2] Write `backend/tests/Concurrency/Signaling/DuplicateRaceTest.php` for one identifier sent together and again after its message is trimmed (FR-020)
- [ ] T046 [P] [US2] Write `frontend/tests/signaling/recovery.spec.ts` for a connection lost before and after a message is applied, repeated delivery, delays, the fixed 2-minute deadline with repeated throttling and with a stated wait that would pass it, message order, gaps, an old-attempt refusal that causes no recovery, a repeated `restart` that causes no second offer, failed application, and leaving after three failed recoveries (FR-015, FR-020, FR-043–045)
- [ ] T047 [P] [US2] Write `frontend/e2e/continuity.spec.ts` for several tabs, separate browser profiles, a closed leader before and during setup, blocked streams and polling only. Also force three failed recoveries, once as the sender and once as the receiver. Confirm that the session is released, the user sees an error, and the other person receives exactly the notice listed in `contracts/messages.md`. Report the time to polling without failing on the provisional target (FR-045, SC-004)

### Implementation

- [ ] T048 [US2] Create `backend/app/Signaling/ConnectionRegistry.php` for one current token per session, release and expiry, counting closing requests until they finish, with claims for takeover at full capacity and at most 10 stream openings a minute (FR-011, FR-012, FR-033, FR-042)
- [ ] T049 [US2] Update `StreamController.php` and `PollController.php` in `backend/app/Http/Controllers/Signaling/` to check the token and principal expiry every 250 ms, detect closed clients, remove connection rows as `data-model.md` defines even when PHP stops the script after a disconnect, and answer extra polls at once (FR-011, FR-012, FR-042)
- [ ] T050 [US2] Create `backend/app/Signaling/DuplicateGuard.php` as the only place that decides duplicates, and call it from `backend/app/Signaling/MessageHandler.php`, including recovery of a lost `share_created` response without storing the code (FR-020, FR-043)
- [ ] T051 [US2] Create `backend/app/Signaling/Retention.php` for the 10-minute delivery limit, separate removal in batches across all shares, trimmed positions and life-of-share identifiers, and `backend/app/Console/Commands/SignalPrune.php` to remove everything expired. Test both guarantees after an idle period in `backend/tests/Feature/Signaling/RetentionTest.php` (FR-014, FR-020, FR-036)
- [ ] T052 [US2] Create `backend/app/Signaling/Resynchronisation.php` to return state and position together and apply the single rule in `data-model.md` for joining the current attempt or starting a new one while the share is locked. Cover every row of its table in `backend/tests/Feature/Signaling/RecoveryAttemptTest.php` (FR-014)
- [ ] T053 [US2] Create `backend/app/Signaling/Presence.php` for contact times, the 2-minute timeout, release of approval and peer notices (FR-040–042)
- [ ] T054 [US2] Create `backend/app/Http/Controllers/Signaling/LeaveController.php` with a repeatable leave action and its optional reason (FR-040, FR-045)
- [ ] T055 [US2] Record applied positions from the request headers in `backend/app/Signaling/Journal.php`, saving `sent_position` before sending, treating acknowledgements as cumulative and refusing any later position (FR-044)
- [ ] T056 [P] [US2] Create `frontend/src/lib/signaling/retry.ts` with delays from 0.5 to 15 seconds, 20% variation, unchanged identifiers, one fixed deadline 2 minutes after the first send that includes waits set by the service, and a result that separates unknown from not accepted (FR-040, FR-043)
- [ ] T057 [P] [US2] Create `frontend/src/lib/signaling/tabs.ts` for leader election and sharing, with a fallback when browser support is missing. After setup has started, a new leader connects with no position (FR-012, FR-014)
- [ ] T058 [US2] Update `frontend/src/lib/signaling/client.ts` to send in order, acknowledge only applied messages, ignore repeats, detect gaps from `previous_position`, reconnect, move to polling and handle controls. After three failed recoveries, call leave with `recovery_failed` and then report the error (FR-010, FR-012, FR-013, FR-044, FR-045)
- [ ] T059 [US2] Add a deliberate "use this tab" action and visible connection errors to `frontend/src/routes/dev/signaling/+page.svelte` (FR-012, FR-045)

**Checkpoint**: US1 and US2 tests pass in Chrome and Firefox.

---

## Phase 5: User Story 3 — Refuse invalid messages (P2)

**Goal**: Faulty or hostile input has no effect. Delivers S2-D4, S2-D5 and S3-D2.

**Independent test**: Send every invalid and boundary case with recipients on each delivery method. Confirm the category, and that nothing is stored or delivered.

### Tests

- [ ] T060 [P] [US3] Write `backend/tests/Feature/Signaling/EnvelopeRefusalTest.php` for missing, extra and malformed fields, invalid UTF-8 and unknown versions (FR-016, FR-017, FR-022)
- [ ] T061 [P] [US3] Write `backend/tests/Feature/Signaling/SizeBoundaryTest.php` for 8,192 and 8,193 bytes, 512 and 513 bytes, 20 and 21 candidates, multibyte text and an oversized batch (FR-018)
- [ ] T062 [P] [US3] Write `backend/tests/Feature/Signaling/IsolationTest.php` for access to other shares, matching responses for unknown shares, reversed timestamps and reused identifiers with new content. This checks the duplicate rules from T050 and does not add another implementation (FR-002, FR-020, FR-021)
- [ ] T063 [P] [US3] Write `frontend/tests/signaling/batches.spec.ts` for count, byte and single-item limits (FR-019)

### Implementation

- [ ] T064 [US3] Complete strict field and candidate checks in `backend/app/Signaling/Envelope.php`, measuring candidates as `contracts/messages.md` defines (FR-016, FR-018)
- [ ] T065 [US3] Enforce the contract's refusal order in `backend/app/Signaling/MessageHandler.php` and confirm refused messages leave no message, identifier or state change, apart from the exceptions in FR-023 (FR-022, FR-023)
- [ ] T066 [P] [US3] Create `frontend/src/lib/signaling/batches.ts` to split candidates by count and bytes, and refuse an oversized item (FR-019)
- [ ] T067 [US3] Use batching for all candidates in `frontend/src/lib/signaling/client.ts` (FR-019)

**Checkpoint**: Every refusal in `contracts/http-api.md` has a passing test, with no unauthorised or duplicate delivery (SC-005).

---

## Phase 6: User Story 4 — Contain abuse (P2)

**Goal**: Limits hold exactly and one attacker cannot stop other shares. Delivers S3-D1, S3-D3 and S3-D4.

**Independent test**: Race requests across each limit with separate processes and confirm the exact number admitted.

### Tests

- [ ] T068 [P] [US4] Write `backend/tests/Feature/Signaling/QuotaTest.php` for the rolling minute, 200 candidates across rejoining, and three sessions, including vanished sessions on other shares. Check that candidate and session refusals have `retryable: false` and no retry time, and that message refusals have both (FR-024–026, FR-029)
- [ ] T069 [P] [US4] Write `backend/tests/Feature/Signaling/JoinThrottleTest.php` for the hourly limit and, separately, delays of 30, 60 and 120 seconds up to one hour, reset after success, blocked attempts, different typed codes, replaced and retired codes, separate addresses and unknown shares (FR-027)
- [ ] T070 [P] [US4] Write `backend/tests/Feature/Signaling/ShareLockTest.php` for 19 and 20 failures, aged failures, blocked attempts, an approved pair and release after sign-in (FR-028)
- [ ] T071 [P] [US4] Write `backend/tests/Concurrency/Signaling/LimitRaceTest.php` for each message, candidate, session, join, stream-opening and lock limit across both methods. Race a stream, a poll and a join for the last session place (FR-026, FR-029, FR-033, SC-006)

### Implementation

- [ ] T072 [US4] Create `backend/app/Signaling/Quotas.php` for messages and candidates, and `backend/app/Signaling/SessionAdmission.php` as the only way to start a session, counting sessions as `data-model.md` defines, called inside the relevant transaction (FR-024–026, FR-029)
- [ ] T073 [US4] Create `backend/app/Signaling/JoinGuard.php` for hourly limits, the exponential backoff formula in `data-model.md` and the 20-failure lock, using protected values only (FR-027, FR-028)
- [ ] T074 [US4] Apply quotas and join checks in `MessageHandler.php` and `ShareLifecycle.php` in `backend/app/Signaling/`, and session admission in `StreamController.php` and `PollController.php` in `backend/app/Http/Controllers/Signaling/`, keeping duplicates uncounted (FR-024–029)
- [ ] T075 [US4] Release a lock after repeated sender sign-in and send `share_locked` from `backend/app/Signaling/JoinGuard.php` (FR-028)
- [ ] T076 [US4] Handle limits in `frontend/src/lib/signaling/client.ts` as `contracts/http-api.md` defines: wait only when `retryable` is true, keep queued messages, and continue without more candidates once they run out. Test both in `frontend/tests/signaling/limits.spec.ts` (FR-024, FR-025, FR-029, FR-043)

**Checkpoint**: All limits pass concurrent tests on MariaDB.

---

## Phase 7: User Story 5 — Operate and size the service (P3)

**Goal**: The operator can see problems, calculate capacity and recover. Delivers S3-D5.

**Independent test**: Cause known events and overload, then compare the counts and follow the runbook.

### Tests

- [ ] T077 [P] [US5] Write `backend/tests/Feature/Signaling/HealthCountsTest.php` to compare induced events with reported counts (FR-030, SC-008)
- [ ] T078 [P] [US5] Write `backend/tests/Concurrency/Signaling/CapacityTest.php` for mixed streams and polls at and above the limit, and for all six sessions replacing their streams together at full capacity. Confirm that held and closing requests never exceed 6 of 8 workers, ordinary requests still meet the SC-003 time, and each session ends with its newest stream. Include old, expired and unknown claims, polls sent back to back, and a worker that stops while closing, which must delay a takeover by no more than about 3 seconds (FR-011, FR-033)
- [ ] T079 [P] [US5] Write `backend/tests/Feature/Signaling/MigrationRehearsalTest.php` for upgrade, rollback and reapplication with existing records on MariaDB (FR-038)
- [ ] T080 [P] [US5] Create `scripts/check-signaling-logs.py` to scan the real nginx, PHP, Laravel and MariaDB logs and events for marked values (FR-031, SC-008)
- [ ] T081 [P] [US5] Create `scripts/signaling-load.py` using the exact load profile in research R15, requiring both response time and zero failed requests in each recovery period, and reporting the recovery time without failing on the provisional target (SC-003, SC-007)

### Implementation

- [ ] T082 [US5] Create `backend/app/Signaling/Capacity.php` with one limit of `W − R`, and use it in both receiving controllers with the stated retry times (FR-033)
- [ ] T083 [US5] Make `frontend/src/lib/signaling/client.ts` wait after a capacity refusal instead of opening a held poll, and retry with its claim when an older stream is closing (FR-033)
- [ ] T084 [US5] Record all events listed in FR-030 through `backend/app/Signaling/EventLogger.php`, storing state-change events in the same transaction (FR-030)
- [ ] T085 [US5] Create `backend/app/Signaling/HealthReport.php` as the single source of health figures (FR-030)
- [ ] T086 [US5] Trial a server command and a local-only page with the owner, and record the comparison and decision in `Devdocs/Phase002/health-view.md` (FR-030)
- [ ] T087 [US5] Keep the chosen view, defaulting to `backend/app/Console/Commands/SignalHealth.php`. If a page is chosen, update `contracts/endpoints.json` and test that production refuses it (FR-030, FR-039)
- [ ] T088 [US5] Run the load test for 15 minutes per method, then overload the service, both with the R15 profile, and record results, peak workers and assumptions in `Devdocs/Phase002/evidence/capacity.md` (FR-032, SC-003, SC-007)
- [ ] T089 [US5] Write `Devdocs/runbooks/signaling.md` with the capacity calculation, stream lifecycle, overload, recovery, host settings and the 15-minute scheduled clean-up (FR-014, FR-032, FR-035)
- [ ] T090 [US5] Have the owner calculate capacity and recover from an overload using only the runbook, and record the result in `Devdocs/Phase002/evidence/runbook.md` (SC-009)

**Checkpoint**: Counts match, logs are clean and the service recovers without repair. The owner has the measured recovery time.

---

## Phase 8: Final Checks

- [ ] T091 [P] Write `backend/tests/Feature/Signaling/ContractTest.php` to compare the running service with every item in `contracts/` (FR-037)
- [ ] T092 [P] Write `Devdocs/Phase002/integration.md` for Phases 003 and 004, covering the client interface, replacement of test principals, the transfer gate that Phases 003 and 004 must supply, the 2-minute rule and the file acknowledgement boundary (FR-037)
- [ ] T093 Run the 15-minute interruption test and record every message sent and applied in `Devdocs/Phase002/evidence/continuity.md` (SC-002)
- [ ] T094 Confirm that no relay, upload route, file field or background process exists, and record the check in `Devdocs/Phase002/evidence/boundaries.md` (FR-007, FR-036)
- [ ] T095 Complete the security review of access checks, limits, logs and rapid stream replacement in `Devdocs/Phase002/evidence/security.md`, and resolve blocking findings
- [ ] T096 Follow `specs/002-signaling-control-plane/quickstart.md` from a clean copy, and record commands, versions and results in `Devdocs/Phase002/evidence/acceptance.md`
- [ ] T097 Record each requirement's evidence and the owner's phase decision in `Devdocs/Phase002/reviews.md`, including a decision on the provisional 10-second and 60-second targets, stating that production hosting is not yet qualified

---

## Dependencies

```text
Setup → Foundation → US1 → US2 → US3 → US4 → US5 → Final checks
```

- US2 needs the delivery built in US1.
- US3 needs US1. It follows US2 because both change the message handler and client.
- US4 needs the sessions and duplicate handling in US2.
- US5 needs all the behaviour that it measures.
- Within a story, write tests first, then the backend, then the client.

## Separable Work

| Phase | Tasks that touch separate files |
|---|---|
| Setup | T002 and T003 after T001; T004–T006; T009 |
| Foundation | T011–T015; T017–T020 after T016 |
| US1 | T026–T030; T036 and T037 after T032; T038 and T039 |
| US2 | T042–T047; T056 and T057 |
| US3 | T060–T063; T066 |
| US4 | T068–T071 |
| US5 | T077–T081 |
| Final checks | T091 and T092 |

## Implementation Strategy

1. Complete Setup, Foundation and US1, then demonstrate the exchange locally.
2. Complete US2 before other work relies on the client, because timed stream closure is normal.
3. Complete US3 and US4 before any untrusted person can reach the service.
4. Complete US5 and the final checks before asking the owner to accept the phase.

US1 alone is only a local demonstration. It is not safe to expose. Commit after each task or related group, and stop at a checkpoint if its tests fail.
