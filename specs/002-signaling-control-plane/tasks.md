# Tasks: Signaling Control Plane

**Input**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/) and [quickstart.md](quickstart.md)

## How to use this list

- Work through the tasks in number order, except that T090 and T097 come last. A task is done when every point under it is met and its tests pass.
- Write the tests in each story first. Run them and check that they fail because the feature is missing, not because the test is broken.
- `[P]` means the task uses different files from the tasks around it, so it can be done alongside them.
- `[US1]` to `[US6]` show which user story the task belongs to.
- Codes in brackets, such as FR-011 and SC-003, are the requirements and success criteria in [spec.md](spec.md) that the task delivers.
- Paths starting with `contracts/`, and the names `data-model.md`, `research.md` and `quickstart.md`, refer to files in `specs/002-signaling-control-plane/`. All other paths start at the repository root.

## Terms

| Term | Meaning |
|---|---|
| Principal | The verified identity sent with a request. This feature uses a test version. |
| Session | One person's presence in one share |
| Stream | A response that stays open for 25–55 seconds and delivers messages as they arrive |
| Poll | A request that waits up to 8 seconds for messages, then returns |
| Held connection | A stream or a waiting poll. Each one occupies a server worker. |
| Position | The number the service gives each stored item to set its delivery order |
| Acknowledge | Tell the service the last position that the client has applied |
| Control | A delivery notice from the service, such as `replaced` or `resync`. It is not a signaling message. |
| Resynchronise | Receive the current share state and a position to continue from, because earlier messages are missing |
| Setup attempt | One try at connecting the two browsers. Its number is called `negotiation`. |
| Claim | A short-lived token that keeps a user's place while their older stream closes |
| Step back | Give up the held connection because the browser has a direct one. The session and approval continue. |
| Check-in | The `ping` that a client sends every 60 seconds while it has stepped back |
| Transfer gate | The check that refuses completion reports unless a transfer is active |
| `W`, `R`, `C` | Server workers, workers kept free for ordinary requests, and the held connection limit (`C = W − R`) |

---

## Phase 1: Setup

**Purpose**: Create the shared constants and the local test environment.

- [X] T001 Create `shared/signaling-protocol.json`. Include every message type, control, refusal category, limit and time value defined in `contracts/`, `data-model.md` and `research.md`.
- [X] T002 [P] Create `backend/config/signaling.php`
  - Read the protocol values from `shared/signaling-protocol.json`.
  - Read `W`, `R` and the test principal setting from the environment.
  - Mount `shared/` read-only at `/var/www/shared` in `backend/compose.yaml`, and check that the existing development container still starts.
- [X] T003 [P] Create `frontend/src/lib/signaling/protocol.ts`
  - Read the values from `shared/signaling-protocol.json` and export them with strict TypeScript types.
  - Allow Vite to read `shared/` in `frontend/vite.config.ts`.
- [X] T004 [P] Create `backend/Dockerfile.acceptance`
  - Use PHP 8.4 FPM with the `pdo_mysql` extension.
  - Install Composer packages from the lock file.
  - Build from the repository root so that `shared/` can be copied into the image.
- [X] T005 [P] Create `backend/docker/acceptance/php-fpm.conf` and `backend/docker/acceptance/php.ini`
  - Run exactly 8 workers.
  - Limit each request to 60 seconds.
  - Turn off the access log and on-screen error details.
- [X] T006 [P] Create `backend/docker/acceptance/nginx.conf`
  - Serve HTTPS on port 8443.
  - Refuse every signaling request on HTTP port 8880 with `insecure_transport`. Do not redirect.
  - Send stream data at once, without buffering.
  - Pass page requests to the Vite development server on this computer.
  - Use the log settings in `research.md` R13.
- [X] T007 Create `backend/compose.acceptance.yaml` after T004–T006
  - Run nginx, PHP-FPM and MariaDB 11.8.
  - Open ports to this computer only.
  - Turn off the MariaDB general and slow query logs.
- [X] T008 Create `scripts/acceptance-local.sh` after T007, with the commands in `quickstart.md`
  - `up` creates the test certificate and test principal key in `.artifacts/acceptance/`, then starts the containers and the Vite server with the test page turned on.
  - `test`, `soak` and `load` run the matching checks. Each reports "not available yet" until its tests exist.
  - `down` removes only what this script created.
- [X] T009 [P] Add `@playwright/test` to `frontend/package.json` and create `frontend/playwright.config.ts` to run tests in Chrome and Firefox at `https://localhost:8443`.
- [X] T010 Update `scripts/ci-local.sh` so that the build artifact includes `shared/`.

**Checkpoint**: The test environment starts, `https://localhost:8443/up` returns 200, and `scripts/ci-local.sh` passes.

---

## Phase 2: Foundation

**Purpose**: Build the storage, identity checks and transaction rules that every story needs. Delivers most of backlog row S2-D1.

### Tests

- [X] T011 [P] Write `backend/tests/Unit/Signaling/ProtocolParityTest.php`. Check that every value in `shared/signaling-protocol.json` matches `contracts/`, and that the limits match the constitution.
- [X] T012 [P] Write `backend/tests/Feature/Signaling/PrincipalTest.php` (FR-002, FR-005)
  - A missing, malformed or expired principal is refused as `unauthenticated`.
  - A principal for another share or the wrong role is refused as `access_denied`.
  - The service does not start in production with test principals turned on.
- [X] T013 [P] Write `backend/tests/Feature/Signaling/TransportSecurityTest.php` (FR-006)
  - An unencrypted request is refused.
  - An unencrypted request is still refused if its headers claim that it was encrypted.
- [X] T014 [P] Write `backend/tests/Unit/Signaling/RedactionTest.php`. Put recognisable marker values in messages, headers and database errors, and check that none appears in the logs (FR-031).
- [X] T015 [P] Create `backend/tests/Concurrency/ConcurrencyTestCase.php`, the base class for tests that need several requests at the same moment
  - Start separate PHP processes and release them together.
  - Use the MariaDB test database.
  - Refuse to run unless the database is marked as disposable.

### Implementation

- [X] T016 Create migrations in `backend/database/migrations/` for every table, key and index in `data-model.md`. Each migration must be reversible (FR-004).
- [X] T017 [P] Create one model for each table in `backend/app/Models/Signaling/`. Use PHP enums for every status and end reason listed in `data-model.md`.
- [X] T018 [P] Create two shared helpers
  - `backend/app/Signaling/Clock.php` gives the current UTC time and can be set by tests.
  - `backend/app/Signaling/ProtectedHash.php` creates the keyed hashes that `data-model.md` calls "protected" values.
- [X] T019 [P] Create `backend/app/Signaling/Refusal.php`. Produce every status, category, reason and field listed under "Refusals" in `contracts/http-api.md` (FR-022).
- [X] T020 [P] Create `backend/app/Signaling/EventLogger.php`, and update `backend/config/logging.php` and `backend/bootstrap/app.php` (FR-031)
  - Write only fields on a fixed list of allowed names.
  - For an exception, log its class name only. Do not log its message, query values or stack trace.
- [X] T021 Create `backend/app/Signaling/Principal.php`, `backend/app/Signaling/PrincipalVerifier.php` and `backend/app/Signaling/TestPrincipalVerifier.php`, following `contracts/principal.md` (FR-002, FR-005).
- [X] T022 Create middleware in `backend/app/Http/Middleware/` that checks these in order: encryption, the 8,192-byte body limit, then the principal (FR-002, FR-006, FR-018).
- [X] T023 Create `backend/app/Signaling/ShareTransaction.php` (FR-029, FR-041)
  - Follow "Transaction rules" in `data-model.md`: step A applies and saves overdue timeouts, then step B handles the request.
  - Always lock rows in the order given there.
  - If MariaDB reports a deadlock, try again up to three times.
- [X] T024 Create `backend/app/Signaling/ConfigurationCheck.php` and `backend/app/Console/Commands/SignalCheck.php` (FR-005, FR-034)
  - Fail if a stream could last longer than the request limit.
  - Fail if test principals are turned on outside the `testing` and `acceptance` environments.
  - Run the check when the application starts and in `backend/docker/acceptance/entrypoint.sh`.
- [X] T025 Create `backend/routes/signaling.php` and register it in `backend/bootstrap/app.php` (FR-039)
  - Add the four signaling routes in `contracts/endpoints.json`, without cookies or Laravel web sessions.
  - Until its controller is built, each route returns 501.
  - Make `scripts/ci-local.sh` fail if the application's routes differ from `contracts/endpoints.json`.

**Checkpoint**: All Phase 2 tests and the route check pass.

---

## Phase 3: User Story 1 — Exchange setup messages (P1) 🎯 First demonstration

**Goal**: A sender and a receiver can complete the full message sequence. Delivers S2-D1 and the basic parts of S2-D2 and S2-D3.

**Independent test**: Run the sequence with every combination of stream and poll. Check that each message reaches only the person it is for.

### Tests

- [X] T026 [P] [US1] Write `backend/tests/Feature/Signaling/ExchangeTest.php` (FR-001, FR-046)
  - Every message type in `contracts/messages.md` works in its allowed direction and is refused in the other.
  - A completion report is accepted once while the transfer gate is open.
  - A completion report is refused if it is from the sender, is for an earlier setup attempt, comes before both peers confirm, or comes after they confirm while the gate is closed.
  - A second report for a completed attempt returns `duplicate: true`, even with a new `msg_id`, and is not delivered again.
  - The `signal:test-transfer` command refuses to run outside the `testing` and `acceptance` environments.
- [X] T027 [P] [US1] Write `backend/tests/Feature/Signaling/ApprovalTest.php` (FR-003)
  - The receiver learns whether they were approved or rejected, both while connected and when they connect afterwards.
  - Approving one receiver rejects the other pending requests.
  - A second approval is refused, and the first pair's unfinished setup continues undisturbed.
  - A receiver without approval cannot send or read connection messages.
  - If someone asks to join while the sender is away, the sender sees the request on connecting.
- [X] T028 [P] [US1] Write `backend/tests/Concurrency/Signaling/ApprovalRaceTest.php`. Approve two receivers at the same moment and check that exactly one is approved (FR-003).
- [X] T029 [P] [US1] Write `frontend/tests/signaling/client.spec.ts`
  - Messages are sent in the correct format.
  - A stream item is read correctly when it arrives in several pieces.
  - Poll items are read correctly.
- [X] T030 [P] [US1] Write `frontend/e2e/exchange.spec.ts` (SC-001)
  - Run the full sequence four times: both on streams, both polling, and each mixed pair.
  - Use `signal:test-transfer` to open the transfer gate before the completion report.

### Implementation

- [X] T031 [US1] Create `backend/app/Signaling/Envelope.php` (FR-016, FR-017)
  - Check the six required fields, the version and the payload for each message type.
  - Keep the original JSON text so that the peer receives it unchanged.
- [X] T032 [US1] Create the stored message queue (FR-004, FR-015)
  - `backend/app/Signaling/Journal.php` gives each item its position, stores it for one session, records `previous_position` and `negotiation`, and returns items in order.
  - `backend/app/Signaling/SessionState.php` produces the `state` item that begins each session and the `session_ended` item that closes it, as `contracts/messages.md` defines.
- [X] T033 [US1] Create `backend/app/Signaling/ShareLifecycle.php` to create a share, record a join request, and approve or reject it. Allow only one approved receiver, following "Receiver states" in `data-model.md` (FR-003).
- [X] T034 [US1] Create the message handling classes (FR-001, FR-003, FR-023, FR-046)
  - `backend/app/Signaling/MessageHandler.php` checks the sender's role, the share's state and the setup attempt number, then saves everything in one transaction.
  - `backend/app/Signaling/TransferGate.php` follows "Transfer gate" in `data-model.md` and is closed by default.
  - `backend/app/Console/Commands/SignalTestTransfer.php` provides `signal:test-transfer`, which opens the gate for tests only.
- [X] T035 [US1] Create `backend/app/Http/Controllers/Signaling/MessageController.php` for `POST /signal/messages`. Return success only after the transaction has been saved (FR-043).
- [X] T036 [P] [US1] Create `backend/app/Http/Controllers/Signaling/StreamController.php` for `GET /signal/stream` (FR-002, FR-008, FR-009, FR-015)
  - Send items in the format in `contracts/http-api.md`.
  - Close after a random time between 25 and 55 seconds.
  - Stop as soon as the principal expires.
- [X] T037 [P] [US1] Create `backend/app/Http/Controllers/Signaling/PollController.php` for `GET /signal/poll` (FR-002, FR-008, FR-015)
  - Return as soon as an item is available, or after 8 seconds.
  - Return no more than 50 items, in the same format as the stream.
  - Stop as soon as the principal expires.
- [X] T038 [P] [US1] Create `frontend/src/lib/signaling/send.ts` to send messages, and `frontend/src/lib/signaling/errors.ts` with a TypeScript type for each refusal.
- [X] T039 [P] [US1] Create `frontend/src/lib/signaling/stream.ts` and `frontend/src/lib/signaling/poll.ts`. Use `fetch`, not `EventSource`, for the reasons in `research.md` R2.
- [X] T040 [US1] Create `frontend/src/lib/signaling/client.ts`. The rest of the application must use it in the same way whether messages arrive by stream or poll (FR-008).
- [X] T041 [US1] Create a test page in `frontend/src/routes/dev/signaling/` for running an exchange by hand. Make `scripts/ci-local.sh` fail if a production build contains it.

**Checkpoint**: US1 tests pass, and two browser windows can complete an exchange on the test page.

---

## Phase 4: User Story 2 — Survive interruptions (P1)

**Goal**: No message is missed or applied twice when connections close, tabs compete or someone disappears. Delivers S2-D2, S2-D3 and part of S3-D2.

**Independent test**: Interrupt an exchange in each way listed below. Compare the messages sent with the messages applied.

### Tests

- [X] T042 [P] [US2] Write `backend/tests/Feature/Signaling/ResumeTest.php` (FR-014, FR-015, FR-044)
  - Every row of "Which position a client starts from" in `contracts/messages.md` gives the stated result.
  - A sender who refreshes the page after sending an offer, before acknowledging anything, receives `resync`.
  - A client can continue after its connection drops straight after `resync`.
  - Deleting only the other person's old messages does not cause a `resync`.
  - Messages for the other person are not reported as missing.
  - If the service fails to send a stored item, the next item's `previous_position` shows the gap.
  - A message more than 10 minutes old is not delivered, even if its row still exists.
  - An acknowledgement up to `sent_position` is accepted, and a later one is refused, including after reconnecting.
- [X] T043 [P] [US2] Write `backend/tests/Feature/Signaling/PresenceTest.php`, using the test clock (FR-002, FR-023, FR-040–042)
  - Someone who returns within 2 minutes keeps their place without new approval.
  - Every row of "Who is told when someone goes" in `contracts/messages.md` gives the stated result for leaving, timing out and failed recovery.
  - A receiver whose place has ended must join and be approved again.
  - A refused message neither cancels a timeout that is due nor restores an ended session.
  - Every row of the contact table in `data-model.md` gives the stated result.
  - More than 2 minutes of `capacity` refusals keeps the person's place.
  - More than 2 minutes of only malformed or denied requests loses it. Include a pending receiver who sends connection messages, and one who tries to join again with a wrong code.
  - When the principal expires, an open stream and a waiting poll both stop delivering. Delivery resumes only with a valid principal.
- [X] T044 [P] [US2] Write `backend/tests/Concurrency/Signaling/ConnectionRaceTest.php` (FR-011, FR-014, FR-041)
  - Six streams opened together by one user leave exactly one open.
  - A stream opened during a waiting poll replaces the poll.
  - A poll from an extra tab does not disturb unfinished setup.
  - If reconnecting, timing out and approving another receiver happen together, no more than one receiver is approved.
  - If both peers recover together, exactly one new setup attempt starts and the sender makes one offer.
- [X] T045 [P] [US2] Write `backend/tests/Concurrency/Signaling/DuplicateRaceTest.php` (FR-020)
  - The same `msg_id` sent several times at once is accepted once.
  - The same `msg_id` is not accepted again after its original message has been deleted.
- [X] T046 [P] [US2] Write `frontend/tests/signaling/recovery.spec.ts` (FR-015, FR-020, FR-043–045)
  - A message is applied once if the connection drops just before or just after the client applies it.
  - An item delivered twice is applied once.
  - Messages are sent in order, one at a time.
  - Sending stops 2 minutes after the first try, even if the service keeps asking the client to wait. It stops sooner if the requested wait would pass that deadline.
  - A missing item causes a resynchronisation.
  - A refusal with the reason `old_negotiation` does not cause a resynchronisation.
  - A repeated `restart` does not cause a second offer.
  - After three failed recoveries in a row, the client leaves and reports an error.
- [X] T047 [P] [US2] Write `frontend/e2e/continuity.spec.ts` (FR-045, SC-004)
  - Several tabs in one browser share one connection.
  - Two separate browser profiles with the same user leave one stream open.
  - If the connected tab closes, another takes over. Test this before setup starts and while it is unfinished.
  - If streams are blocked, the client changes to polling by itself. Report how long this takes, but do not fail the test for missing the provisional 10-second target.
  - An exchange works from start to finish by polling alone.
  - After three failed recoveries, the session ends, the user sees an error, and the other person receives the notice in `contracts/messages.md`. Test this for the sender and the receiver.

### Implementation

- [X] T048 [US2] Create `backend/app/Signaling/ConnectionRegistry.php` to record held connections (FR-011, FR-012, FR-033, FR-042)
  - Allow one current connection per session. A new stream replaces the older stream or poll.
  - Allow at most 10 stream openings a minute per session.
  - Shorten and remove rows as `signal_connections` in `data-model.md` defines.
  - Leave the limit across all users, and claims, to T082.
- [X] T049 [US2] Update `StreamController.php` and `PollController.php` in `backend/app/Http/Controllers/Signaling/` (FR-002, FR-011, FR-012, FR-042)
  - Check every 250 ms whether the connection has been replaced or the principal has expired.
  - Notice when the client has disconnected.
  - Remove the connection's row at the point `data-model.md` defines for each kind of ending, even if PHP stops the script because the client disconnected.
  - Answer a poll at once if the user already has a held connection for that share.
- [X] T050 [US2] Create `backend/app/Signaling/DuplicateGuard.php` and call it from `backend/app/Signaling/MessageHandler.php` (FR-020, FR-043)
  - This is the only class that decides whether a `msg_id` has been used before.
  - For a repeated message, return the saved result.
  - For a repeated `share_created`, follow the rule for a new join code in `contracts/http-api.md`. Never store the code itself.
- [X] T051 [US2] Create message expiry and deletion (FR-014, FR-020, FR-036)
  - First write `backend/tests/Feature/Signaling/RetentionTest.php`. Check, after a period with no requests, that expired messages are not delivered and that the clean-up command deletes them.
  - `backend/app/Signaling/Retention.php` stops delivery 10 minutes after acceptance. During normal requests it also deletes up to 100 expired rows at a time and updates `trimmed_position`.
  - Keep each `msg_id` until the share ends.
  - `backend/app/Console/Commands/SignalPrune.php` provides `signal:prune`, which deletes everything that has expired.
- [X] T052 [US2] Create recovery on the service (FR-014)
  - First write `backend/tests/Feature/Signaling/RecoveryAttemptTest.php` to cover every row of the table under "Starting a new setup attempt" in `data-model.md`.
  - `backend/app/Signaling/Resynchronisation.php` returns the share state and position together. It uses that section's rule to decide whether the peer joins the current setup attempt or starts a new one.
  - Keep the share locked while deciding.
- [X] T053 [US2] Create `backend/app/Signaling/Presence.php` (FR-040–042)
  - Record the last contact, following the contact table in `data-model.md`.
  - End a session 2 minutes after its last contact and free the approved place.
  - Send the notices in `contracts/messages.md`.
- [X] T054 [US2] Create `backend/app/Http/Controllers/Signaling/LeaveController.php` for `POST /signal/leave`. Accept the optional reason in `contracts/http-api.md`. Calling it again has no further effect (FR-040, FR-045).
- [X] T055 [US2] Add acknowledgements to `backend/app/Signaling/Journal.php` (FR-044)
  - Save `sent_position` before sending each group of items.
  - Read the applied position from the request headers. It covers every earlier item too.
  - Refuse a position later than `sent_position`.
- [X] T056 [P] [US2] Create `frontend/src/lib/signaling/retry.ts` (FR-040, FR-043)
  - Wait 0.5 seconds before the first retry and double the wait each time, up to 15 seconds. Vary each wait randomly by up to 20%.
  - Use the same `msg_id` for every try.
  - Stop 2 minutes after the first try, including any wait the service asks for.
  - Report "outcome unknown" if any try had no response. Otherwise report "not accepted".
- [X] T057 [P] [US2] Create `frontend/src/lib/signaling/tabs.ts` (FR-012, FR-014)
  - Use Web Locks to choose one connected tab, and BroadcastChannel to share its messages with the others.
  - If the browser lacks either feature, let each tab connect and rely on the service's one-stream rule.
  - A tab that takes over after setup has started connects without a position, because the direct connection closed with the old tab.
- [X] T058 [US2] Add recovery to `frontend/src/lib/signaling/client.ts` (FR-010, FR-012, FR-013, FR-044, FR-045)
  - Send messages in order, one at a time.
  - Acknowledge a message only after applying it, and ignore repeats.
  - Use `previous_position` to find missing items, then resynchronise.
  - Reconnect when a stream closes, and change to polling when streams do not work.
  - Respond to every control in `contracts/messages.md`.
  - After three failed recoveries in a row, call leave with the reason `recovery_failed`, then report the error.
- [X] T059 [US2] Update `frontend/src/routes/dev/signaling/+page.svelte`. Add a "Use this tab" button that takes the stream back from another tab, and show connection errors on the page (FR-012, FR-045).

**Checkpoint**: US1 and US2 tests pass in Chrome and Firefox.

---

## Phase 5: User Story 3 — Refuse invalid messages (P2)

**Goal**: An invalid message is refused with the correct category and is never stored or delivered. Delivers S2-D4, S2-D5 and S3-D2.

**Independent test**: Send every invalid message below while recipients are connected by stream and by poll. Check the refusal, the database and what each recipient received.

### Tests

- [X] T060 [P] [US3] Write `backend/tests/Feature/Signaling/EnvelopeRefusalTest.php` (FR-016, FR-017, FR-022)
  - Each missing, extra or malformed field is refused as `malformed`.
  - Invalid UTF-8 is refused as `malformed`.
  - An unknown version is refused as `unsupported_version`.
- [X] T061 [P] [US3] Write `backend/tests/Feature/Signaling/SizeBoundaryTest.php` (FR-018)
  - Accept a message of 8,192 bytes and refuse one of 8,193, including with multibyte characters.
  - Accept a candidate of 512 bytes and refuse one of 513.
  - Accept 20 candidates and refuse 21.
  - Refuse 20 valid candidates if the whole message is over 8,192 bytes.
- [X] T062 [P] [US3] Write `backend/tests/Feature/Signaling/IsolationTest.php` (FR-002, FR-020, FR-021)
  - A participant cannot use another share.
  - An unknown share and another person's share give the same response.
  - Sender timestamps that run backwards do not change the delivery order.
  - If a `msg_id` is used again with different content, the first message stands and the second is not delivered. Test the class from T050. Do not add another duplicate check.
- [X] T063 [P] [US3] Write `frontend/tests/signaling/batches.spec.ts`. Check that candidates are split at 20 items and at 8,192 bytes, and that one candidate over 512 bytes is refused before sending (FR-019).

### Implementation

- [X] T064 [US3] Finish the checks in `backend/app/Signaling/Envelope.php` so that T060 and T061 pass. Refuse unknown fields, and measure each candidate as "Size rules" in `contracts/messages.md` defines (FR-016, FR-018).
- [X] T065 [US3] Update `backend/app/Signaling/MessageHandler.php` (FR-022, FR-023)
  - Run the checks in the order given in `contracts/http-api.md`.
  - A refused message must not save a message, `msg_id` or state change. The only exceptions are those listed in FR-023.
- [X] T066 [P] [US3] Create `frontend/src/lib/signaling/batches.ts` to split candidates into messages within both limits, and report an error for a candidate over 512 bytes (FR-019).
- [X] T067 [US3] Update `frontend/src/lib/signaling/client.ts` to send all candidates through `batches.ts` (FR-019).

**Checkpoint**: Every refusal in `contracts/http-api.md` that has been built so far has a passing test. No test delivers a message to the wrong person or applies it twice (SC-005).

---

## Phase 6: User Story 4 — Contain abuse (P2)

**Goal**: Every limit holds exactly, and one attacker cannot stop other people's shares. Delivers S3-D1, S3-D3 and S3-D4.

**Independent test**: Send requests from separate processes at the same moment and check that each limit admits exactly the permitted number.

### Tests

- [X] T068 [P] [US4] Write `backend/tests/Feature/Signaling/QuotaTest.php` (FR-024–026, FR-029)
  - The 61st message within any 60 seconds is refused with `retryable: true` and a retry time.
  - The 201st candidate is refused with `retryable: false` and no retry time. Leaving and joining again does not reset the count.
  - The fourth session is refused with `retryable: false` and no retry time.
  - Sessions on other shares that have had no contact for 2 minutes do not count.
- [X] T069 [P] [US4] Write `backend/tests/Feature/Signaling/JoinThrottleTest.php` (FR-027)
  - The sixth attempt within an hour is refused, whatever codes were typed. This includes codes that have been replaced or retired.
  - Delays are 30, 60 and 120 seconds after the fifth, sixth and seventh failures in a row, and never exceed one hour. Test this separately from the hourly limit.
  - A successful join resets the delay. A blocked attempt does not lengthen it.
  - Other network addresses and other shares are not affected.
  - An unknown share is limited in the same way as a real one.
- [X] T070 [P] [US4] Write `backend/tests/Feature/Signaling/ShareLockTest.php` (FR-028)
  - 19 failed joins within an hour do not lock the share. The 20th does.
  - Failures more than an hour old do not count.
  - Attempts blocked by the join limit do not count.
  - An approved pair can continue after the lock.
  - The lock ends when the sender signs in again.
- [X] T071 [P] [US4] Write `backend/tests/Concurrency/Signaling/LimitRaceTest.php` (FR-026, FR-029, FR-033, SC-006)
  - Send simultaneous requests across each limit: messages, candidates, sessions, joins, stream openings and the share lock. Exactly the permitted number is admitted.
  - Use both streams and polls where the limit applies to both.
  - Open a stream, open a poll and join a share together when one session place is left. Exactly one succeeds.

### Implementation

- [X] T072 [US4] Create the message, candidate and session limits (FR-024–026, FR-029)
  - `backend/app/Signaling/Quotas.php` checks the message and candidate limits in the same transaction that saves the message.
  - `backend/app/Signaling/SessionAdmission.php` is the only class that starts a session. It counts sessions as `data-model.md` defines and adds the new one in the same transaction.
- [X] T073 [US4] Create `backend/app/Signaling/JoinGuard.php` (FR-027, FR-028)
  - Apply five attempts an hour, the delay formula in `data-model.md`, and the lock after 20 failures.
  - Store hashed share and network address values only.
- [X] T074 [US4] Connect the limits to the existing classes (FR-024–029)
  - Call `Quotas` and `JoinGuard` from `MessageHandler.php` and `ShareLifecycle.php` in `backend/app/Signaling/`.
  - Call `SessionAdmission` from `ShareLifecycle.php`, and from `StreamController.php` and `PollController.php` in `backend/app/Http/Controllers/Signaling/`.
  - Do not count a repeated message a second time.
- [X] T075 [US4] Update `backend/app/Signaling/JoinGuard.php` to send `share_locked` to the sender when a share locks, and to remove the lock when the sender signs in again (FR-028).
- [X] T076 [US4] Handle limits in the browser client (FR-024, FR-025, FR-029, FR-043)
  - First write `frontend/tests/signaling/limits.spec.ts` to cover the points below.
  - Update `frontend/src/lib/signaling/client.ts` to follow "Client behaviour" in `contracts/http-api.md`. Retry only when `retryable` is true, after the stated time. Do not retry a refused join automatically.
  - Keep messages that have not been sent yet while waiting.
  - When no candidates are left, stop sending them but continue the exchange.

**Checkpoint**: All US4 tests pass on MariaDB.

---

## Phase 7: User Story 5 — Operate and size the service (P3)

**Goal**: The operator can see problems, work out capacity and recover from overload. Delivers S3-D5.

**Independent test**: Cause a known number of events and an overload. Check the reported numbers, then recover using only the runbook.

### Tests

- [X] T077 [P] [US5] Write `backend/tests/Feature/Signaling/HealthCountsTest.php`. Cause a known number of each event in FR-030 and check that the report shows the same numbers (FR-030, SC-008).
- [X] T078 [P] [US5] Write `backend/tests/Concurrency/Signaling/CapacityTest.php` with `W = 8` and `R = 2` (FR-011, FR-033)
  - Six held connections are accepted in any mix of streams and polls. A seventh is not held and receives a retry time.
  - At full capacity, all six users replace their streams together. Held and closing connections never exceed six, ordinary requests still meet the SC-003 time, and each user ends with their newest stream.
  - A claim that has been replaced, has expired or is unknown gives the result in `data-model.md`.
  - A poll sent straight after another is not blocked by the one that has just finished.
  - If a worker stops while closing a stream, the replacement is delayed by no more than about 3 seconds.
- [X] T079 [P] [US5] Write `backend/tests/Feature/Signaling/MigrationRehearsalTest.php`. On MariaDB with existing records, apply the migrations, undo them and apply them again. The records that existed beforehand must be unchanged (FR-038).
- [X] T080 [P] [US5] Create `scripts/check-signaling-logs.py`. Search the actual nginx, PHP, Laravel and MariaDB logs, and the stored events, for the marker values used in tests. Fail if any is found (FR-031, SC-008).
- [X] T081 [P] [US5] Create `scripts/signaling-load.py` (SC-003, SC-007)
  - Follow the load profile in `research.md` R15 exactly.
  - Fail if SC-003 is not met, or if the service does not recover within 5 minutes.
  - Count a recovery period only if it meets the response time and no request fails.
  - Report the recovery time, but do not fail for missing the provisional 60-second target.

### Implementation

- [X] T082 [US5] Create `backend/app/Signaling/Capacity.php`, and use it in `ConnectionRegistry.php`, `StreamController.php` and `PollController.php` (FR-033)
  - Limit all held connections together to `C = W − R`, including connections that are still closing.
  - When there is no room for both streams, close the older one first and give the newer one a claim. Follow `signal_claims` and `signal_capacity` in `data-model.md`.
  - Return the retry times in `contracts/http-api.md`.
- [X] T083 [US5] Update `frontend/src/lib/signaling/client.ts` (FR-033)
  - After a `capacity` refusal, wait for the stated time. Do not open a poll in the meantime.
  - If the reason is `replacing`, retry with the claim.
- [X] T084 [US5] Record every event listed in FR-030 through `backend/app/Signaling/EventLogger.php`. If the event changes stored state, save it in the same transaction as the change. Save a refusal event after the refused transaction has been undone (FR-030).
- [X] T085 [US5] Create `backend/app/Signaling/HealthReport.php` to calculate all health figures. Any command or page must get its figures from this class (FR-030).
- [X] T086 [US5] Build a simple trial of a server command and of a web page that works only on this computer. Show both to the owner, and record the comparison and their choice in `Devdocs/Phase002/health-view.md` (FR-030).
- [X] T087 [US5] Finish the option the owner chose and remove the other (FR-030, FR-039)
  - If the owner makes no choice, finish the command in `backend/app/Console/Commands/SignalHealth.php`.
  - If the owner chooses the page, add it to `contracts/endpoints.json` and test that it is refused in production.
- [X] T088 [US5] Run `scripts/acceptance-local.sh load` (FR-032, SC-003, SC-007)
  - Measure streams for 15 minutes, then polls for 15 minutes, then the overload and recovery.
  - Record the results, the highest number of busy workers, the supported number of shares and the assumptions in `Devdocs/Phase002/evidence/capacity.md`.
- [X] T089 [US5] Write `Devdocs/runbooks/signaling.md` (FR-014, FR-032, FR-035)
  - How to calculate the supported number of shares from `W` and `R`.
  - How streams open, close and are replaced.
  - How to recognise an overload and recover from it.
  - Which hosting settings to check.
  - How to schedule `signal:prune` every 15 minutes, which is required before real data is used.
- [ ] T090 [US5] Ask the owner to calculate capacity and recover from a practice overload using only the runbook. Record what happened in `Devdocs/Phase002/evidence/runbook.md` (SC-009).

**Checkpoint**: The reported numbers are correct, the logs contain no marker values, and the service recovers from overload without repair.

---

## Phase 8: Final checks

- [X] T091 [P] Write `backend/tests/Feature/Signaling/ContractTest.php`. Check that the running service matches every endpoint, header, message, control, refusal and limit in `contracts/` (FR-037).
- [X] T092 [P] Write `Devdocs/Phase002/integration.md` for the people building Phases 003 and 004 (FR-037)
  - How to use the browser client.
  - How to replace test principals with real sign-in.
  - That they must supply the real rule for opening the transfer gate.
  - How the 2-minute timeout affects long transfers and sleeping devices.
  - That this feature acknowledges setup messages only. Phase 004 must acknowledge file chunks.
- [X] T093 Run `scripts/acceptance-local.sh soak`, a 15-minute exchange with repeated interruptions. Record the numbers sent, applied, missed and applied twice in `Devdocs/Phase002/evidence/continuity.md`. The last two must be zero (SC-002).
- [X] T094 Check that the service has no file relay, upload endpoint, field for file content or permanently running background process. Record how each was checked in `Devdocs/Phase002/evidence/boundaries.md` (FR-007, FR-036).
- [X] T095 Carry out a security review and record it in `Devdocs/Phase002/evidence/security.md`
  - Cover access checks, limits, log contents and rapid stream replacement.
  - Fix every critical and high finding before T097.
- [X] T096 Follow `quickstart.md` in a fresh copy of the repository. Record the commands, software versions and results in `Devdocs/Phase002/evidence/acceptance.md`.
- [X] T097 Prepare `Devdocs/Phase002/reviews.md` for the owner's decision
  - Link each requirement to its evidence.
  - Ask the owner to decide on the provisional 10-second and 60-second targets.
  - State that no production host has been tested or approved.
  - Record whether the owner accepts the phase.

---

## Phase 9: User Story 6 — Step back once connected (P2)

Added on 2026-12-23, after the owner reviewed the finished service. The owner approved the design, its timings and the start of work the same day.

**Goal**: Two people with a direct connection use no server place, and can return if they lose it.

**Independent test**: Ten pairs step back and hold no connections while three new pairs set up at full speed. A stopped service does not disturb them, and a lost connection starts one new attempt.

All reports are synthetic. Phase 004 makes real direct connections.

### Tests

- [X] T098 [P] [US6] Write `backend/tests/Feature/Signaling/SteppingBackTest.php` (FR-047, FR-048, FR-049, FR-050)
  - Check every row of both tables under "Stepping back" in `data-model.md`.
  - Check `direct`, `waiting`, `replaced` and `next_ping_ms` in each answer, and that a plain `ping` answers as before.
  - A peer that checked in 9 minutes ago is not timed out when the other peer starts a new attempt. It then has 2 minutes.
  - Ordinary contact does not shorten a direct period.
  - After 10 minutes without a check-in, the session ends and the other peer is told.
  - Stepped-back sessions count towards the limit of three.
- [X] T099 [P] [US6] Write `backend/tests/Concurrency/Signaling/SteppingBackRaceTest.php` for MariaDB. Both peers report `lost` together, or one reports it while the other reloads. Exactly one new attempt starts (SC-012).
- [X] T100 [P] [US6] Write `frontend/tests/signaling/direct.spec.ts` (FR-048, FR-049)
  - Check every row of the stepped-back table in `contracts/http-api.md`.
  - After 5 minutes without any answer from the service, the client is still running and has not called leave.
  - A client that is told `replaced` never opens a stream, unless a held poll shows that only its own closing stream was counted.
  - Late news of an earlier attempt's connection is ignored.
- [X] T101 [P] [US6] Extend `HealthCountsTest.php`, `RedactionTest.php`, `ProtocolParityTest.php`, `ContractTest.php` and `MigrationRehearsalTest.php` for the new events, header, answer fields, timings and columns (FR-030, FR-031, FR-037, FR-038).

### Implementation

- [X] T102 [US6] Add the header, report values and the times `direct_ping_ms` (60,000) and `direct_period_ms` (600,000) to `shared/signaling-protocol.json`. Read them in `frontend/src/lib/signaling/protocol.ts`.
- [X] T103 [US6] Add `present_until` and `direct_negotiation` to `signal_sessions` in the signaling migration, which has not been released, and to `backend/app/Models/Signaling/Session.php`.
- [X] T104 [US6] Use `present_until` for every timeout in `Presence.php`, `SessionAdmission.php`, `HeldRequest.php` and `HealthReport.php` in `backend/app/Signaling/`. Remove `Presence::cutoff()`. Every existing test must still pass before continuing (FR-040, FR-041).
- [X] T105 [US6] Create `backend/app/Signaling/DirectConnection.php` for the reports, and call it from `MessageHandler.php`. Update `SetupAttempt.php` to give stepped-back peers a new reconnection period and clear their reports. Share the code that sends `restart` with `Resynchronisation.php` (FR-047, FR-049).
- [X] T106 [US6] Record the three new events, show the number of people stepped back in `HealthReport.php` and `SignalHealth.php`, and do not count their polls as moves to polling (FR-030).
- [X] T107 [US6] Make `ConfigurationCheck.php` fail unless the check-in interval is shorter than the reconnection period, and that is shorter than the direct period.
- [X] T108 [US6] Update `frontend/src/lib/signaling/client.ts` and `send.ts` (FR-047, FR-048, FR-049)
  - Add `directConnected(attempt)` and `directLost(attempt)`, and the status `direct`.
  - Remember when both peers have confirmed, and report only after that.
  - Send check-ins separately from the ordinary queue, so that a failure cannot stop the client.
- [X] T109 [US6] Add buttons for both reports to the test page `TestPage.svelte`, and extend `frontend/e2e/continuity.spec.ts` with stepping back, returning, reloading and a second browser, in Chrome and Firefox.
- [X] T110 [US6] Add the stepped-back stage in `research.md` R15 to `scripts/signaling-load.py`, and a 5-minute outage to `scripts/check-signaling-restart.py` (SC-010, SC-011).

### Repeat the checks

The service and client have changed, so the earlier results no longer cover them.

- [X] T111 [US6] Run `scripts/ci-local.sh`, `scripts/acceptance-local.sh test all`, `soak` and `load`. Replace the results in `capacity.md`, `continuity.md` and `boundaries.md` in `Devdocs/Phase002/evidence/`. Name the commit that was tested, or the git tree if it was not committed yet.
- [X] T112 [US6] Repeat the security review for the changed code, and update `security.md` in the same folder. Cover false reports, repeated `lost` reports and the longer period for which a place is kept.
- [X] T113 [US6] Update `Devdocs/runbooks/signaling.md`, `Devdocs/Phase002/integration.md` and `Devdocs/Phase002/reviews.md` to describe the finished behaviour. Then repeat T096 in a fresh copy.

**Checkpoint**: SC-010, SC-011 and SC-012 are met, and every earlier check still passes. Then do T090 and T097.

---

## Dependencies

```text
Setup → Foundation → US1 → US2 → US3 → US4 → US5 → Final checks (T091–T096) → US6 → T090 and T097
```

- US2 needs the message delivery built in US1.
- US3 follows US2 because both change `MessageHandler.php` and `client.ts`.
- US4 needs the sessions and duplicate check built in US2.
- US5 measures everything built before it.
- US6 changes the timeouts from US2 and the client, so it repeats the measurements. T104 comes before T105 so that the timeout change is proved by itself.

## Tasks that can be done side by side

| Phase | Tasks |
|---|---|
| Setup | T002 and T003 after T001; T004, T005 and T006; T009 |
| Foundation | T011–T015; T017–T020 after T016 |
| US1 | T026–T030; T036 and T037 after T032; T038 and T039 |
| US2 | T042–T047; T056 and T057 |
| US3 | T060–T063; T066 |
| US4 | T068–T071 |
| US5 | T077–T081 |
| Final checks | T091 and T092 |
| US6 | T098–T101 |

## Build order

1. Complete Setup, Foundation and US1, then demonstrate an exchange locally.
2. Complete US2 before other features use the client, because streams close every minute by design.
3. Complete US3, US4 and T082–T083 before anyone untrusted can reach the service. T082 adds the overall connection limit.
4. Complete the rest of US5, the final checks and US6 before asking the owner to accept the phase.

Commit after each task or small group of related tasks. If a checkpoint fails, fix it before starting the next phase.
