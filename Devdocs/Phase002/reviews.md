# Phase 002 review: signaling control plane

**The owner accepted Phase 002 for continued local development on 2026-12-23.** This does not approve deployment, release or real data.

Merged to `main` on 2026-12-26 in [PR #6](https://github.com/peternicholls/RavenGate/pull/6).

## Decisions needed

| # | Question | Recommendation | Your decision |
|---|---|---|---|
| 1 | How should health be shown: a server command or a web page? Try both in [health-view.md](health-view.md). | The command | The command, for now. A browser dashboard later. |
| 2 | Is the runbook good enough? Work out the capacity for a given number of workers, then recover from the [practice overload](../runbooks/signaling.md#practise-it), using only the runbook. | Do this before accepting | It is good enough to move forward |
| 3 | Is 10 seconds the right target for moving to polling? | Keep it. The slowest case takes 9.2 s, so there is little margin. | Keep it for now, and adjust it with experience |
| 4 | Is 60 seconds the right target for recovering from an overload? | Keep it, and measure again on the chosen host | Keep it for now, and adjust it with experience |
| 5 | When the service is full, should connected people keep their place each time their stream renews? At present they compete with people who are waiting, so their messages can be delayed. The slowest took 46 s in a 60-second overload, and a longer one could be worse. One person more than the six places is enough to start this. | Yes, as a change before deployment. It needs a small change to the plan, so it was not made here. | No place is held once two people are connected directly: the service steps back. See below. |
| 6 | Do you accept the changes to the approved plan listed below? | Yes: they fill gaps and change no agreed behaviour | Accepted on 2026-12-23 |
| 7 | Do you accept Phase 002 for continued local development? | After 1–6 | Accepted on 2026-12-23 |

**About decision 5.** Built on 2026-12-23 as tasks T098–T113, after the owner approved the design and its starting values: a check-in every 60 seconds and a direct period of 10 minutes. Once two people are connected directly, they hold no connection to the service. A transfer continues if the service gives up on it. The design is in [data-model.md](../../specs/002-signaling-control-plane/data-model.md#stepping-back). People who are still setting up can compete for places as before.

## Results

| Check | Result |
|---|---|
| Tests in a [fresh copy](evidence/acceptance.md) | All passed: 254 on MariaDB, 36 in Chrome and Firefox, 89 for the client |
| [15-minute exchange](evidence/continuity.md) with 75 interruptions | 364 messages: none missed, none applied twice |
| [Speed at capacity](evidence/capacity.md) | 3 shares setting up at once with 8 workers. 95% of messages arrived within 0.27 s (target 2 s), and ordinary requests took under 0.03 s (target 1 s). None failed. |
| [Stepping back](evidence/capacity.md#while-ten-pairs-are-connected-directly) | 10 pairs connected directly held no places, and 3 new shares ran at full speed beside them |
| [Service stopped for 5 minutes](evidence/continuity.md) while two people had stepped back | Both kept their places |
| Moving to polling (provisional target 10 s) | About 1.1 s when streams are refused; 9.2 s when they are silent |
| Recovery from overload (provisional target 60 s) | Immediate for ordinary requests, including with every due request counted. Not measured for messages. |
| Messages between connected people **during** an overload | **Can be slow: 95% within 22–31 s, slowest 46 s**, in two of six 60-second overloads. The other four showed no delay, by chance. None were lost. This affects setup only, not transfers. |
| [Security review](evidence/security.md) | No critical or high findings; four medium |

## Independent review

Another agent [reviewed commit `84fb928`](independent-review.md) on 2026-12-23. It repeated the test suites, which passed, and reported six findings. All six were confirmed.

| Finding | Response |
|---|---|
| R002-01, high: approval could hang while the offer was being sent | **Fixed.** The client no longer waits for the offer. If the offer cannot be made, the client leaves and reports `offer_failed`. Before, a failure went unreported. If another tab has taken over by then, the failure is ignored. On a restart, the page is now told to drop the old connection before it is asked for a new offer. |
| R002-02, medium: following tabs could apply messages out of order | **Fixed.** Each tab applies one message at a time, including while the connection moves between tabs. |
| R002-03, medium: the recovery check could pass on incomplete results | **Fixed and measured again.** See [capacity.md](evidence/capacity.md#repeated-with-a-stricter-check). |
| R002-04, medium: the runbook trial is incomplete | **Open.** T090 needs the owner's capacity calculation. |
| R002-05, medium: a page was not told that another browser had taken over | **Fixed.** The page can now offer "Use this tab". |
| R002-06, low: documents disagreed about the status | **Fixed** in the specification, the phase plan and the phase list. |

New tests are in `callbacks.spec`, `direct.spec` and `continuity.spec`. The unit tests failed before the fixes and pass now. No server behaviour changed: one later commit, `cdddd5a`, only reformatted `ShareTransaction.php`.

## Conditions before deployment or real data

**No production host has been tested or approved.** Accepting this phase does not approve deployment or release.

1. Agree how long to keep operational events, and remove older ones. Until then anyone can fill the table with refused requests ([security finding 1](evidence/security.md#findings)).
2. Limit requests by address at the web server (security findings 1 and 2).
3. Agree how long to keep records of ended shares and protected identities (security finding 3).
4. Decide whether approved pairs should keep a place while they set up (security finding 4). Stepping back removed the problem for running transfers only.
5. Schedule `signal:prune` every 15 minutes.
6. Measure capacity on the chosen host and check its settings with the [runbook](../runbooks/signaling.md#5-host-settings-to-check).
7. Replace test sign-in with real sign-in (Phase 003).
8. Obtain an independent security review. The security review was made by the author of the code, and the independent review above did not replace it.

## Changes to the approved plan

Made while building, since the plan was approved in commit `7666c78`.

| Document | Change | Why |
|---|---|---|
| [http-api.md](../../specs/002-signaling-control-plane/contracts/http-api.md) | Listed the `Raven-Leave-Reason` header in the table | It was described under "leave" but missing from the table |
| [messages.md](../../specs/002-signaling-control-plane/contracts/messages.md) | `peer_left` includes the current setup attempt number | Without it, the next pair could start with an old number and be refused |
| messages.md | Stated that `previous_position` is empty for `state` and `resync` | It was not defined |
| [data-model.md](../../specs/002-signaling-control-plane/data-model.md) | Added `last_method` to sessions | Needed to count moves to polling |
| data-model.md | Listed `last_attempt_at` for join limits | Needed for the 24-hour removal that was already specified |
| [quickstart.md](../../specs/002-signaling-control-plane/quickstart.md) | Added browsers, a port, run times and short trial options | Found by following it |

The test page is in `+page.testpage` and `TestPage.svelte`, not the `+page.svelte` named in the tasks. SvelteKit ignores that file name in normal builds, so the page cannot reach production.

Added while building stepping back, **after** the owner accepted the design:

| Document | Change |
|---|---|
| [http-api.md](../../specs/002-signaling-control-plane/contracts/http-api.md) | If the service says that a client was replaced within 3 seconds of closing its own stream, the client polls once to find out whether that is true. A sender whose session has ended stops instead of polling. |
| [tasks.md](../../specs/002-signaling-control-plane/tasks.md) | Pages name the setup attempt when they report a direct connection, so late news of an old connection cannot cancel a new attempt |

## Evidence for each requirement

PHP tests are in `backend/tests`, browser tests in `frontend/e2e` and client tests in `frontend/tests/signaling`.

| Requirement | Evidence |
|---|---|
| FR-001 message types and directions | `ExchangeTest`, `ContractTest`, `exchange.spec` |
| FR-002 checks on every request | `PrincipalTest`, `IsolationTest`, `ExchangeTest` |
| FR-003 one approved receiver | `ApprovalTest`, `ApprovalRaceTest` |
| FR-004 state survives reconnects and restarts | `ResumeTest`, `ConnectionRaceTest`, `scripts/check-signaling-restart.py` |
| FR-005 test sign-in only in tests | `PrincipalTest` |
| FR-006 encryption only | `TransportSecurityTest`, [acceptance.md](evidence/acceptance.md) |
| FR-007, FR-036, FR-039 no relay, uploads, background process or unlisted endpoint | [boundaries.md](evidence/boundaries.md), `ContractTest`, `ci-local.sh` |
| FR-008 same rules for both methods | `ExchangeTest`, `ResumeTest`, `QuotaTest` |
| FR-009, FR-010 stream lifetime and reconnecting | `ResumeTest`, `recovery.spec`, [continuity.md](evidence/continuity.md) |
| FR-011, FR-012 one stream; extra tabs | `ConnectionRaceTest`, `callbacks.spec`, `direct.spec`, `continuity.spec` |
| FR-013 moving to polling | `continuity.spec`, `recovery.spec` |
| FR-014, FR-015 retention, positions and new setup attempts | `RetentionTest`, `ResumeTest`, `RecoveryAttemptTest` |
| FR-016, FR-017, FR-022, FR-023 format, version and refusals | `EnvelopeRefusalTest`, `ContractTest` |
| FR-018, FR-019 sizes and splitting | `SizeBoundaryTest`, `batches.spec` |
| FR-020, FR-021 repeated messages and timestamps | `DuplicateRaceTest`, `IsolationTest` |
| FR-024, FR-025, FR-026, FR-029 message, candidate and session limits | `QuotaTest`, `LimitRaceTest`, `limits.spec` |
| FR-027 join limit | `JoinThrottleTest`, `LimitRaceTest` |
| FR-028 share lock | `ShareLockTest`, `LimitRaceTest` |
| FR-030 events and health view | `HealthCountsTest`, [health-view.md](health-view.md) |
| FR-031 private logs | `RedactionTest`, `scripts/check-signaling-logs.py` |
| FR-032 supported number of shares | [capacity.md](evidence/capacity.md) |
| FR-033 capacity and reserve | `CapacityTest`, `limits.spec`, [capacity.md](evidence/capacity.md) |
| FR-034 unsafe settings | `PrincipalTest` |
| FR-035 runbook | [signaling.md](../runbooks/signaling.md) |
| FR-037 integration contract | `ContractTest`, `ProtocolParityTest`, [integration.md](integration.md) |
| FR-038 upgrade and rollback | `MigrationRehearsalTest` |
| FR-040, FR-041, FR-042 leaving and timeouts | `PresenceTest`, `ConnectionRaceTest` |
| FR-043, FR-044, FR-045 acknowledgement, retry and recovery | `recovery.spec`, `callbacks.spec`, `ResumeTest`, `continuity.spec` |
| FR-046 completion reports | `ExchangeTest` |
| FR-047 reporting a direct connection and stepping back | `SteppingBackTest`, `direct.spec`, `continuity.spec` |
| FR-048 failed check-ins do no harm | `direct.spec`, `scripts/check-signaling-restart.py` |
| FR-049 one new attempt after a loss | `SteppingBackTest`, `SteppingBackRaceTest`, `direct.spec`, `continuity.spec` |
| FR-050 check-ins carry almost nothing | `ContractTest`, [security.md](evidence/security.md#stepping-back), [boundaries.md](evidence/boundaries.md) |

| Success criterion | Evidence |
|---|---|
| SC-001 every message in every combination | `ExchangeTest`, `exchange.spec` in Chrome and Firefox |
| SC-002 15-minute exchange | [continuity.md](evidence/continuity.md) |
| SC-003 speed at capacity | [capacity.md](evidence/capacity.md) |
| SC-004 moving to polling | `continuity.spec`; times above |
| SC-005 invalid input | `EnvelopeRefusalTest`, `SizeBoundaryTest`, `IsolationTest`, `DuplicateRaceTest` |
| SC-006 exact limits | `LimitRaceTest`, `QuotaTest`, `CapacityTest` |
| SC-007 recovery from overload | [capacity.md](evidence/capacity.md) |
| SC-008 counts and logs | `HealthCountsTest`, `check-signaling-logs.py` |
| SC-009 operator can use the runbook | **Accepted by the owner as good enough to move forward** (decision 2). The owner [ran the practice overload](evidence/runbook.md). A capacity calculation is still to be recorded (T090). |
| SC-010 stepped-back people hold no place | [capacity.md](evidence/capacity.md#while-ten-pairs-are-connected-directly) |
| SC-011 a 5-minute outage does no harm | [continuity.md](evidence/continuity.md) |
| SC-012 one new attempt | `SteppingBackRaceTest`, `continuity.spec` |

## Decision record

| Date | Decision | Reason |
|---|---|---|
| 2026-12-23 | Health is shown by the server command. A browser dashboard for operators is wanted later. | Get the underlying code working first |
| 2026-12-23 | The changes to the approved plan listed above are accepted. | They fill gaps and change no agreed behaviour |
| 2026-12-23 | The service steps back once two people are connected directly. | The direct connection carries the work. Trust and privacy call for the least possible involvement. |
| 2026-12-23 | The 10-second and 60-second targets stay provisional. Timings that adapt to network quality may be considered later. | Adjust with experience |
| 2026-12-23 | The runbook is good enough to move forward. | None recorded |
| 2026-12-23 | Phase 002 is accepted for continued local development. | None recorded |
