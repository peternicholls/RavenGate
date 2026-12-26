# Phase 002 planning review — 2026-12-23

Reviewed revision `07f97e4` against [constitution 1.3.0](../../.specify/memory/constitution.md), the [PRD](../../Devdocs/PRD.md) and the [phase plan](../../Devdocs/SprintPhases/002-platform-foundations-and-signaling-control-plane.md). All 45 functional requirements and nine success criteria have associated work in the [97 tasks](tasks.md).

All 17 findings are open. The review recommends resolving the two critical and nine high findings before implementation. Proposed changes below have not been applied. Line references use the reviewed revision.

| ID | Severity | Finding and evidence | Proposed resolution and verification |
|---|---|---|---|
| C1 | Critical | [Spec](spec.md) L227 and T069/T073 allow any increasing failed-join delay. The constitution requires exponential backoff. | Define exponential progression from 30 seconds and reset rules. Test successive failures and the independent hourly ceiling. |
| C2 | Critical | Spec L24,191 and [messages](contracts/messages.md) L30–36 pass completion through without an active-transfer check. The contract requires transfer_id while PRD L216 specifies an empty payload. | Reconcile the payload and define how to reject stale or unrelated reports under the constitution’s signaling rule. Preserve Phase 003 ownership of closure and code retirement. |
| I1 | High | Spec L206,237, [plan](plan.md) L31,122 and [research](research.md) L39 leave replacement versus capacity refusal unresolved when all slots are occupied. | Define atomic replacement at capacity. Test simultaneous replacements while measuring actual worker use and the ordinary-request reserve. |
| I2 | High | Spec L254–255 and [data model](data-model.md) L25,79–85 use share-wide positions for recipient-specific delivery. An apparent gap can be another recipient’s message. | Define recipient continuity or predecessor information. Test interleaved recipients and genuine loss separately. |
| I3 | High | Spec L218,254 requires both delivery once and redelivery after a lost acknowledgement. | Distinguish single durable acceptance, repeatable delivery and single application. Test loss before and after application. |
| I4 | High | Spec L253, research L45, [HTTP contract](contracts/http-api.md) L97–104 and T056 bound retry delay without a clear submission retry budget. | Define the stopping condition, interaction with the two-minute timeout and visible outcome on exhaustion. |
| A1 | High | Spec L225–229 and HTTP contract L88–104 direct clients to wait even when a lifetime candidate quota cannot recover. | Distinguish permanent exhaustion from temporary throttling. Test responses with and without a retry time. |
| A2 | High | Spec L209, research L58 and T052 require one restart but do not define how simultaneous recovery requests identify the same attempt. | Define an atomic restart condition. Verify both peers recovering together advance negotiation only once. |
| G1 | High | Spec L164–165,194 and T012/T036–037/T049 lack an explicit live principal-expiry test. | Advance a controlled clock during a stream and a waiting poll. Verify delivery stops at expiry and resumption requires a valid principal. |
| G2 | High | Spec L226,262, messages L96 and T068–074 allow sender sessions to begin on receiving requests while quota enforcement is described in the message transaction. | Apply the same atomic quota to stream, poll and join admission. Race all three paths for the last place. |
| G3 | High | Spec L255 requires leaving after three failed recoveries. T046/T058–059 do not explicitly verify leave and peer notification. | Require the leave action in T058 and verify session release, peer notice and a visible error end to end. |
| U1 | Medium | Spec L254, data model L53–55 and T055 lack a defined way to reject acknowledgements beyond issued positions. | Specify how the service validates sent positions. Test future and foreign positions across reconnects. |
| U2 | Medium | Spec L209, plan L42 and data model L157–165 describe ten-minute retention but request-driven pruning may leave idle records longer. | Separate delivery expiry from physical removal. Define and verify both guarantees after an idle interval. |
| U3 | Medium | Spec L292–296 and T081/T088 lack a fixed load profile for latency and recovery measurements. | Pin message rate, ordinary-request mix, sampling and percentile calculation for each transport. |
| U4 | Medium | Spec L227,307 and T069/T073 use a provisional join-throttle key. | Document the canonical target and test rotated codes, retired codes and unknown targets. |
| A3 | Medium | Spec L293,296,312 and T047/T088 treat proposed 10-second fallback and 60-second recovery targets as acceptance thresholds. | Confirm both targets or mark them provisional consistently in the acceptance instructions. |
| D1 | Low | Spec L218–219,254 and T045/T050–051/T062 split replay and recovery responsibilities across US2 and US3. | Identify the authoritative duplicate-handling implementation while retaining complementary race and validation tests. |

## Resolutions — 2026-12-23

All 17 findings were accepted. The first set of changes, in `74fdf87`, was recorded here as resolving all of them. A recheck found that C2, I1, I4, A2, G3 and U3 were only partly resolved. The [recheck section](#recheck-of-74fdf87--2026-12-23) records the further changes and takes precedence over those rows. The table above is the original review of `07f97e4` and is unchanged. These are design changes only. The listed tasks still have to prove them.

| ID | Resolution | Where | Verified by |
|---|---|---|---|
| C1 | Backoff is 30 seconds after the fifth failure in a row, doubling up to one hour. Reset rules are defined. The hourly limit applies separately. | FR-027, data model | T069, T073 |
| C2 | The payload is empty, as the PRD requires. A header names the setup attempt. Early, stale and wrong-sender reports are refused, and repeats have no effect. Closure stays in Phase 003. | FR-046, messages, HTTP contract | T026, T034 |
| I1 | A newer stream takes over its session's place in one step, even at capacity. Openings are limited to 10 a minute per session. | FR-033, data model, R6 | T048, T071, T078 |
| I2 | Every item names the item stored before it for that recipient, so real gaps show up. | FR-015, data model | T042, T046 |
| I3 | A message is accepted once, may be delivered again, and is applied once. | FR-020, FR-044, SC-005 | T045, T046 |
| I4 | Sending stops after 2 minutes without acknowledgement. The client leaves and reports an unknown outcome. | FR-043, HTTP contract | T046, T056 |
| A1 | Refusals say whether waiting can help. Running out of candidates has no retry time and does not end the exchange. | FR-029, HTTP contract | T068, T076 |
| A2 | One rule, applied under the share lock, starts a new attempt only if the peer has used the current one. A repeated `restart` and an ordinary state conflict never start another. | FR-014, data model, messages, HTTP contract, R9 | T027, T042, T044, T046, T052 |
| G1 | Expiry is checked before each item and every 250 ms, for streams and waiting polls. | HTTP contract | T043, T049 |
| G2 | Stream, poll and join use one admission step. | FR-029, data model | T071, T072, T074 |
| G3 | The client must call leave after three failed recoveries. The release, notice and error are tested end to end. | FR-045, messages | T046, T047, T058 |
| U1 | Acknowledgements are cumulative. The service records the latest position sent to each session and refuses anything later. | FR-044, data model | T042, T055 |
| U2 | Delivery stops at 10 minutes. Removal is separate and needs a scheduled command every 15 minutes before real data is used. | FR-014, data model | T042, T051, T089 |
| U3 | The load profile, sampling and percentile method are fixed. | R15 | T081, T088 |
| U4 | The owner confirmed the limit is per share. The key is the share identifier in the request. | FR-027, data model | T069, T073 |
| A3 | The owner kept both targets provisional. They are reported and reviewed, but do not fail acceptance by themselves. | SC-004, SC-007, quickstart | T047, T088, T097 |
| D1 | T050 creates the only duplicate check. Other tasks test it. | Tasks | T045, T050, T062 |

## Recheck of `74fdf87` — 2026-12-23

The independent recheck confirmed 11 findings as resolved, found six partly resolved and added one, I5. All seven were accepted and changed as follows. They await independent confirmation.

| ID | Severity | Remaining problem | Change | Where | Verified by |
|---|---|---|---|---|---|
| C2 | Critical | Two confirmations do not show that a transfer is active. | A transfer gate stays closed in normal use, so completion is refused. Only synthetic tests can open it. Phases 003 and 004 must supply the real rule. | FR-046, data model, messages | T026, T030, T034, T092 |
| I1 | High | Simultaneous replacements could use both reserved workers. | Closing requests count until they finish. Without room for both, the older closes first and a claim keeps the place. Held requests never use the reserve. | FR-033, data model, HTTP contract, R6 | T048, T078, T082, T083, T088 |
| I4 | High | Two definitions of the 2-minute deadline. | One fixed deadline from the first send. It includes waits set by the service. | FR-043, HTTP contract, R7 | T046, T056 |
| A2 | High | The specification always required a new offer, but the data model did not. | A peer that has used the attempt starts a new one. Otherwise it joins the current one. | FR-014, data model, messages | T044, T052 |
| G3 | High | The notice after a sender leaves was unclear. | One table gives the notices for each role and reason. | FR-045, messages | T043, T047, T054 |
| U3 | Medium | Recovery ignored failed requests. | Each recovery period needs both the response time and no failed requests. | SC-007, R15 | T081, T088 |
| I5 | High | Refused requests updated contact, against FR-023. | Contact is a stated exception for limit, capacity and state refusals only. It changes nothing else. | FR-023, data model | T043, T065 |
