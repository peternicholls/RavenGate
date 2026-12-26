# Feature Specification: Signaling Control Plane

**Feature Branch**: `002-signaling-control-plane`

**Created**: 2026-12-23

**Status**: Accepted by the owner on 2026-12-23 for continued local development only. T090 is still open. See the [decision record](../../Devdocs/Phase002/reviews.md#decision-record).

**Input**: No description was typed with the command. Scope was inferred from the open document, [Phase 002 — Platform Foundations & Signaling Control Plane](../../Devdocs/SprintPhases/002-platform-foundations-and-signaling-control-plane.md), and covers Sprints 2 and 3 as listed in the [accepted backlog](../../Devdocs/Sprint01/phase002.csv).

## Overview

Before two browsers can send a file directly to each other, they must find each other and agree how to connect. This feature provides the service that passes those setup messages between a sender and a receiver. It must keep working through interruptions and on modest shared hosting, refuse anything malformed or unauthorised, and never handle file content.

Two delivery methods are required: a live **stream**, used first, and **polling**, used when a stream cannot be held open. Both must behave the same way.

### Scope boundary with Phase 003

| Concern | This feature | Phase 003 |
|---|---|---|
| Identity | Checks a verified principal on every request. Uses a test-only principal until real sign-in exists. | Real sign-in and identity claims |
| Approval | Carries the request and decision, records the approved receiver, and limits peer messages to that pair. Frees the place when the receiver leaves or times out. | Approval screens, replacement of a receiver who is still present, full lifecycle policy |
| Short comparison code (SAS) | Carries `sas_confirm` between the approved pair | Deriving and displaying the code, bilateral gating, mismatch counting and lock |
| Completion | Carries `transfer_complete` from the approved receiver to the sender, but only while a transfer is active. Here only synthetic tests can make one active. | Closing the share and retiring its code. With Phase 004, deciding when a transfer is active. |
| Direct connection | Lets each browser give up its server connection once it reports a direct one, and starts setup again if that is lost. Only synthetic reports are used here. | Phase 004 makes the real connection and reports it. Phase 005 decides how a transfer resumes. |
| Delivery guarantees | Acknowledges, retries and recovers setup messages | File accuracy belongs to Phases 004 and 005: chunk acknowledgement, resending of missing chunks, whole-file SHA-256 checks and resume from confirmed ranges (FR-TRANSFER-004, 005 and 007, FR-RESUME-016) |
| Abuse limits | Message, candidate, session and join limits, and lockout after failed joins | Share-creation and active-share limits |

File transfer, application-layer encryption and user interface polish are also out of scope.

## Clarifications

### Session 2026-12-23

- Q: Should the sender and receiver each get their own message and candidate allowance? → A: Be relaxed with allowances. Each participant has their own, at the limits the constitution fixes.
- Q: Should the join limit count per share or per code typed? → A: Per share, whatever code is typed. Confirmed after review.
- Q: Which database should this feature be designed for and tested against? → A: MariaDB.
- Q: How should the operator see signaling health? → A: Undecided. It needs research and testing during this feature.
- Q: How long is a disconnected participant's place kept? → A: 2 minutes.
- Q: Are the 10-second polling and 60-second overload recovery targets firm? → A: No. They are provisional. They are measured and reported, and the owner decides after seeing results.
- Q: What delivery guarantee is needed? → A: Acknowledgement, recovery and error handling comparable to TCP. This feature applies it to setup messages. Phases 004 and 005 apply it to files.

- Q: What is the service's role once two people are connected directly? → A: It steps back. The direct connection carries the work, no server place is held for it, and the service collects only what shows that both sides are working.
- Q: Which health view is used? → A: The server command, for now. A browser dashboard for operators is wanted later.
- Q: How often does a stepped-back client check in, and when does the service give up on it? → A: Every 60 seconds, and after 10 minutes. These are starting values.
- Q: If the service gives up while the direct connection still works, does the transfer continue? → A: Yes. It cannot then be recorded as complete, and setting up again needs a new approval.
- Q: Are the 10-second and 60-second targets settled after measurement? → A: They stay provisional and will be adjusted with experience.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sender and receiver exchange setup messages (Priority: P1)

A sender opens a share and a receiver asks to join. The sender sees the request and decides. If approved, the two browsers exchange everything they need to attempt a direct connection.

**Why this priority**: Every later phase depends on this exchange. Without it there is no product.

**Independent Test**: With two test principals, run the full message sequence over each delivery method and in mixed pairs. Confirm that each message reaches only its intended recipient.

**Acceptance Scenarios**:

1. **Given** a sender with an open share, **When** an authorised receiver asks to join, **Then** the sender receives one join request and no one else does.
2. **Given** a pending request, **When** the sender approves or rejects it, **Then** the requesting receiver learns the outcome.
3. **Given** an approved pair, **When** either peer sends a connection or comparison message that its role permits, or the receiver reports completion of an active transfer, **Then** the other peer receives it unchanged.
4. **Given** one peer using the stream and the other using polling, **When** they run the full sequence, **Then** message content, authorisation and outcomes match a run where both use the same method.
5. **Given** a receiver who has not been approved, **When** they send or try to read peer connection messages, **Then** the request is refused and nothing is delivered.
6. **Given** a share with an approved receiver, **When** the sender approves a different receiver, **Then** the second approval is refused and the first pair is unaffected.
7. **Given** two pending requests, **When** both are approved at the same moment, **Then** exactly one receiver is approved.
8. **Given** an active transfer in the current setup attempt, **When** the approved receiver reports completion, **Then** the sender receives it once. A report is refused if it comes from an earlier attempt, before both peers have confirmed, or after they have confirmed but before a transfer is active.

---

### User Story 2 - The exchange survives interruptions (Priority: P1)

Streams are closed on purpose every minute or less, networks drop, and people open second tabs. The exchange continues without the user having to do anything.

**Why this priority**: Timed closure is a normal event on the target hosting, so an exchange that cannot resume would fail routinely.

**Independent Test**: Run a continuous exchange while forcing closures, network drops, a second tab and an expired resume position. Compare the messages sent with those applied.

**Acceptance Scenarios**:

1. **Given** an open stream, **When** its lifetime ends between 25 and 55 seconds, **Then** the client reconnects from the last message it applied, with none missed or applied twice.
2. **Given** a user with a stream open for a share, **When** they open a second stream for the same share, **Then** the first receives a `replaced` notice and closes, and the second stays active.
3. **Given** a client that has been replaced, **When** it continues, **Then** it polls from its last position and does not reopen a stream automatically.
4. **Given** a network that does not allow streams to stay open, **When** the client connects, **Then** it moves to polling without user action and continues from the same position.
5. **Given** a resume position older than the retained messages, **When** the client reconnects by either method, **Then** it is told explicitly to resynchronise and is not silently given a partial history.
6. **Given** a client with no position and a share whose earliest messages are no longer retained, **When** it connects by either method, **Then** it is told to resynchronise in the same way.
7. **Given** a client told to resynchronise, **When** it does so, **Then** it receives the current share state and a position to continue from, and misses nothing sent after that position. If it had already used the unfinished setup attempt, a new attempt starts with a new offer. If not, it joins the current attempt from the beginning and receives any offer already sent, unless that history is no longer available, in which case a new attempt starts.
8. **Given** a user with one held connection for a share, **When** another of their tabs polls for the same share, **Then** that poll is answered at once and does not hold a second connection.
9. **Given** an approved peer whose connection drops, **When** they reconnect within the reconnection period, **Then** they resume from their last position without a new approval.
10. **Given** an approved receiver who does not return within the reconnection period, **When** it ends, **Then** their approval and session end, the sender is told, and the sender can approve another request on the same share.
11. **Given** an approved receiver who chooses to leave, **When** they do so, **Then** their place is freed at once and the sender is told.
12. **Given** a receiver whose approval has timed out, **When** they return, **Then** their messages are refused until they ask to join and are approved again.
13. **Given** a sender who does not return within the reconnection period, **When** it ends, **Then** the pairing and the approved receiver's session end, and that receiver is told why. Receivers still waiting for a decision are told that the sender is away.
14. **Given** several streams opened at the same moment by one user for one share, including from different browsers, **When** they settle, **Then** exactly one remains and the others have been told they were replaced.
15. **Given** a message whose acknowledgement is lost, **When** the client sends it again with the same identifier, **Then** it is acknowledged and the recipient applies it once.
16. **Given** a client that cannot apply a message after repeated recovery attempts, **When** the retry limit is reached, **Then** the exchange stops with a clear error and the other peer is told.
17. **Given** both peers lose their place in the same setup attempt, **When** they recover at the same moment, **Then** exactly one new attempt starts and both join it.
18. **Given** messages for both peers are interleaved, **When** each peer receives its own, **Then** neither mistakes the other's messages for a gap, and a message that is really missing is detected.

---

### User Story 3 - Invalid and replayed messages are refused (Priority: P2)

The project owner needs assurance that a faulty or hostile client cannot corrupt an exchange, reach another share or cause a message to act twice.

**Why this priority**: These checks protect the trust steps built in Phase 003. They need a working exchange to protect.

**Independent Test**: Send each invalid case and boundary pair over both delivery methods. Confirm the refusal category and that nothing was stored for delivery or delivered.

**Acceptance Scenarios**:

1. **Given** a message with a missing or malformed required field, **When** it is sent, **Then** it is refused as malformed.
2. **Given** a message with an unknown protocol version, **When** it is sent, **Then** it is refused as an unsupported version, distinct from malformed.
3. **Given** a complete message of 8,192 bytes, **When** it is sent, **Then** it is accepted. At 8,193 bytes it is refused as oversized, including when the text contains multibyte characters.
4. **Given** a connection candidate of 512 bytes, or a batch of 20 candidates within the total size limit, **When** it is sent, **Then** it is accepted. A candidate of 513 bytes, a batch of 21, or a batch of 20 that exceeds the total size limit is refused as oversized.
5. **Given** a message already accepted from a participant in a share, **When** the same message identifier arrives again, concurrently or after a reconnect, **Then** the message is accepted once and applied once by the recipient, even if it has to be delivered again.
6. **Given** a participant in one share, **When** they name a different share, **Then** access is denied without revealing whether that share exists.
7. **Given** two valid messages whose sender timestamps run backwards, **When** they are sent, **Then** both are delivered and the timestamps do not affect their order.
8. **Given** a missing, expired or wrong-role principal, **When** any request is made, **Then** it is refused before any share state changes.
9. **Given** an unencrypted connection, **When** a signaling request is made, **Then** it is refused.
10. **Given** a production configuration with test principals enabled, **When** the service starts, **Then** startup fails.
11. **Given** an accepted message that is no longer retained, **When** its identifier is sent again while the share is open, **Then** it is not accepted or applied again.
12. **Given** an open stream or a waiting poll, **When** the principal expires, **Then** delivery stops at once and resumes only with a valid principal.

---

### User Story 4 - Abuse is contained (Priority: P2)

Someone who floods the service or guesses share codes is slowed and then stopped, while other people's shares keep working.

**Why this priority**: The service must not be exposed to untrusted users without limits, but the limits are only meaningful once the exchange works.

**Independent Test**: Using a controlled clock, race requests across each limit over both delivery methods and check the exact number admitted.

**Acceptance Scenarios**:

1. **Given** a session that has sent 60 messages within a minute, **When** it sends another, **Then** that message is refused with an indication of when to retry, and is not delivered.
2. **Given** a session that has relayed 200 candidates, **When** another is sent, **Then** it is refused, even after a minute passes, a reconnect or a change of delivery method.
3. **Given** a user with three active sessions, **When** they start a fourth, **Then** it is refused. Closing one frees a place.
4. **Given** five join attempts against one share from one network address within an hour, **When** a sixth is made, **Then** it is refused, even if each attempt used a different code. Attempts from another address or against another share are unaffected, and these attempts alone do not lock the share.
5. **Given** 19 failed joins for a share within an hour across several addresses, **When** a twentieth fails, **Then** the share is locked against further joins until its sender reauthenticates.
6. **Given** 20 failed joins where the first is more than an hour old, **When** the lock is evaluated, **Then** the share is not locked.
7. **Given** five failed joins from one address, **When** it retries during the delay, **Then** the attempt is refused. Once the delay has ended and the hourly window has passed, an attempt is admitted.
8. **Given** a session that has used both its message and candidate allowances, **When** a minute passes, **Then** it can send messages again but no further candidates.
9. **Given** a participant who leaves a share and rejoins it, **When** they send candidates, **Then** the earlier candidates still count towards the limit.
10. **Given** a participant who has used all 200 candidates, **When** another is refused, **Then** the refusal says that waiting will not help, and the exchange continues with the candidates already sent.
11. **Given** a user with two active sessions, **When** they open a stream, open a poll and join, each for a different share, at the same moment, **Then** exactly one new session starts.

---

### User Story 5 - The operator can see and size the service (Priority: P3)

The person running the service can see whether exchanges are healthy, knows how many shares the host can support, and has instructions for when it runs short.

**Why this priority**: This is needed before deployment. The earlier stories can be shown locally without it.

**Independent Test**: Cause a known number of closures, reconnects, replacements and failures, then compare the reported counts. Exceed the documented capacity and follow the runbook to recover.

**Acceptance Scenarios**:

1. **Given** a known set of induced events, **When** the operator opens the signaling health view, **Then** the reported counts match.
2. **Given** load at the documented capacity, **When** ordinary requests are made, **Then** they still respond within the agreed time.
3. **Given** load above the documented capacity, **When** further streams or waiting polls are requested, **Then** the excess is refused explicitly with a time to retry, ordinary requests keep their reserve, and service recovers when load falls.
4. **Given** test records containing marked addresses, credentials, share and user identifiers and message bodies, **When** application logs, web server logs and metrics are inspected, **Then** none of the marked values appear.
5. **Given** a disposable database holding existing records, **When** the stored data is upgraded, rolled back and upgraded again, **Then** the existing records remain intact.
6. **Given** the local hosting profile with no permanently running background process or socket server, **When** the full exchange runs, **Then** it completes.
7. **Given** the integration contract, **When** it is checked against the running service, **Then** every message, delivery control, refusal category, limit and principal field matches.
8. **Given** an endpoint that is not on the approved list, **When** the automated checks run, **Then** they fail.
9. **Given** a service at full capacity, **When** a connected user opens a newer stream for the same share, **Then** the older stream closes first, the newer one takes its place, and the reserved workers stay free throughout, even if every connected user does this together.

---

### User Story 6 - The service steps back once people are connected (Priority: P2)

Once two browsers are connected directly, neither holds a connection to the service. Each sends a short check-in from time to time. If the direct connection is lost, they return and set it up again.

**Why this priority**: The service exists to set up a trusted connection, not to supervise a transfer. Holding server places during transfers would limit the number of transfers for no benefit.

**Independent Test**: Using synthetic reports, have several approved pairs step back. Check that they hold no connections while new pairs set up at full speed, that a stopped service does not disturb them, and that a lost connection leads to one new setup attempt.

**Acceptance Scenarios**:

1. **Given** an approved pair who have both confirmed the current attempt, **When** one browser reports a direct connection, **Then** its server connection closes and its place is free for someone else.
2. **Given** a peer who has not confirmed, is not approved or names a future attempt, **When** it reports a direct connection, **Then** the report is refused and nothing changes.
3. **Given** a pair who have stepped back, **When** the service is unreachable for 5 minutes, **Then** neither client stops or reports a failed exchange, and their next check-in after it returns is accepted.
4. **Given** a pair who have stepped back, **When** both report at the same moment that the connection is lost, **Then** exactly one new attempt starts, the approval still stands, and both must confirm again.
5. **Given** a pair who have stepped back, **When** one reloads the page, **Then** a new attempt starts and the other is not timed out because it last checked in some time ago.
6. **Given** a message waiting for a peer who has stepped back, **When** that peer next checks in, **Then** it is told, collects the message and steps back again.
7. **Given** a peer who has stepped back and then sends nothing for the direct period, **When** the period ends, **Then** their session ends and the other peer is told as in FR-040.
8. **Given** a peer who has stepped back, **When** the same user opens the share in another browser, **Then** the first browser does not take the connection back.

### Edge Cases

- **Two tabs competing**: only a deliberate user action may take the stream back from a newer tab. Otherwise the tabs would replace each other indefinitely.
- **Delivered but not yet applied**: if a connection drops before the client applies a message, the message is sent again and the client applies it once.
- **Same identifier, different content**: the first accepted message stands and the later content is never delivered.
- **Simultaneous requests at a limit**: the limit holds exactly, whichever requests are admitted.
- **Share closed or expired during an exchange**: later messages are refused, and no reconnect or retry reopens the share.
- **Principal expires during a stream or waiting poll**: delivery stops, and the client must present a valid principal to resume.
- **Recipient disconnected**: messages wait within the retention window. After that, the recipient must resynchronise.
- **Several polling tabs**: only one waits on a held connection. The others are answered at once, so tabs cannot use up capacity or cancel each other repeatedly.
- **Single oversized item**: an item too large to split is refused by the client before sending, and by the service if sent anyway.
- **Join blocked by throttling**: it is not counted again towards the share lock, so one address cannot lock a share by itself.
- **Lock during an approved exchange**: the lock stops new joins only. The approved pair continues.
- **Check-ins stop while the direct connection still works**: the service eventually frees its records, but the client does not stop the transfer. Completion can no longer be reported for that pairing, and setting up again needs a new approval.
- **Only one browser notices that the direct connection is lost**: its report starts the new attempt, and the other learns of it at its next check-in.
- **Unsafe configuration**: the service does not start if stream lifetime settings are invalid, or if test principals are enabled in production.

## Requirements *(mandatory)*

### Functional Requirements

Terms such as *session* and *position* are defined under [Key Entities](#key-entities).

#### Message exchange and access

- **FR-001**: The system MUST support all signaling message types in the table below, in the stated directions only.

| Message | From | Outcome |
|---|---|---|
| `share_created` | Sender | Opens the share |
| `share_join` | Receiver | Asks to join |
| `share_request` | Service | Tells the sender about a join request |
| `share_approved`, `share_rejected` | Sender | Records the decision and informs the affected receiver |
| `sdp_offer` | Sender | Delivered to the approved receiver |
| `sdp_answer` | Approved receiver | Delivered to the sender |
| `ice_candidate`, `sas_confirm` | Either approved peer | Delivered to the other peer |
| `transfer_complete` | Approved receiver | Delivered to the sender while a transfer is active. Does not close the share in this feature. |
| `ping`, `pong` | Either participant | Keepalive with the service. Not delivered to the other peer. |

- **FR-002**: The system MUST verify the principal, its expiry, its membership of the named share and its role before accepting or delivering any message.
- **FR-003**: The system MUST limit peer connection, comparison and completion messages to the sender and the approved receiver. A share MUST have at most one approved receiver, including when approvals arrive together. While one is approved, approving another MUST be refused. The place is freed only as FR-040 describes. Replacing a receiver who is still present belongs to Phase 003.
- **FR-004**: The system MUST persist share state, participants, retained messages, positions and replacement markers so that any request can be served consistently after a reconnect or service restart.
- **FR-005**: Test principals MUST work only in isolated tests. The service MUST refuse to start if they are enabled in production, and MUST NOT offer anonymous access.
- **FR-006**: The system MUST accept signaling traffic over encrypted connections only.
- **FR-007**: The system MUST NOT accept, relay or store file content or decryption keys, and MUST NOT provide any relay for file traffic.

#### Delivery and continuity

- **FR-008**: The system MUST offer streaming and polling with the same messages, authorisation, positions, limits and refusal categories.
- **FR-009**: The service MUST close each stream after a randomised lifetime of 25 to 55 seconds.
- **FR-010**: The client MUST reconnect automatically after a stream closes and resume from the last message it applied.
- **FR-011**: The system MUST allow one active stream per user per share. The service MUST enforce this itself, using state shared by all its workers, and MUST NOT rely on the client. The newest stream wins: the older one MUST receive a `replaced` notice and close within 1 second. If several open together, exactly one MUST remain. The limit is fixed at one for version 1 and is not a user setting.
- **FR-012**: A replaced client MUST continue by polling and MUST NOT reopen a stream without a deliberate user action. Each user MUST have at most one held connection per share, whether a stream or a waiting poll. While one is held, that user's other polls for the share MUST be answered at once, with a minimum interval before the next. Tabs in the same browser SHOULD share one connection, with another tab taking over if the connected tab closes. Other browsers and devices are covered by the service's own enforcement.
- **FR-013**: The client MUST move to polling without user action when it cannot establish or hold a stream, continuing from the same position. A capacity refusal is different and follows FR-033.
- **FR-014**: The system MUST retain messages for a bounded, documented period and MUST NOT deliver them after it ends, even if they have not yet been removed. Physical removal MUST have its own documented limit. A client MUST receive an explicit `resync` notice, never a partial history, when messages it needs are no longer retained. This applies to an older position and to a first connection with no position. The `resync` response MUST give the current share state visible to that participant and a new position, with no gap between them. If connection setup was unfinished, or the client has lost its page and with it the direct connection, recovery MUST follow one rule. If the recovering peer has already used the current attempt, by sending or acknowledging a connection or comparison message in it, a new attempt MUST start, both approved peers MUST be told, and the sender MUST make a new offer. If it has not, it MUST join the current attempt from its beginning and no new offer is needed if one already exists. If the attempt's earlier messages are no longer available, a new attempt MUST start instead. Peers recovering together MUST therefore start only one new attempt.
- **FR-015**: The service MUST assign positions that define delivery order. The position, `replaced`, `resync` and leaving a share are delivery controls, not signaling message types. The position MUST stay outside the message envelope. Each delivered item MUST identify the item stored before it for the same recipient, so that a client can tell a real gap from another recipient's message.

#### Validation and replay

- **FR-016**: Every signaling message MUST contain `type`, `version`, `msg_id`, `timestamp`, `share_id` and `payload`. The system MUST refuse messages with missing or malformed fields.
- **FR-017**: The system MUST refuse any unknown protocol version.
- **FR-018**: The system MUST refuse, with status 413, any complete message over 8,192 bytes of serialised UTF-8 text, any single candidate over 512 bytes, and any batch of more than 20 candidates. Connection descriptions MUST fit within the complete message limit.
- **FR-019**: The client MUST split candidate batches before sending so that each message meets both the count and total size limits.
- **FR-020**: The system MUST accept a given `msg_id` from a given participant in a given share only once, including under concurrent submission and after reconnecting. Delivery MAY repeat until the recipient acknowledges it, and the recipient's client MUST apply it only once. Accepted identifiers MUST be remembered until the share closes or expires, even after the messages themselves are no longer retained.
- **FR-021**: The system MUST NOT use sender timestamps to order messages or to decide whether a message is a replay.
- **FR-022**: The system MUST document stable refusal categories that distinguish at least malformed, unsupported version, access denied, oversized and limit exceeded.
- **FR-023**: A refused message MUST NOT be stored for delivery, delivered, or change share state other than abuse counters and any resulting lock. One further exception is allowed: a well-formed request from a current member still counts as contact under FR-040, even if it is refused for a limit, capacity or the current state. A request refused for any other reason MUST NOT count as contact. A timeout that is already due may take effect during a refused request, because time causes it and not the message.

#### Limits and abuse controls

- **FR-024**: The system MUST limit each session to 60 messages per minute.
- **FR-025**: The system MUST limit each session to 200 relayed candidates over its whole life. A participant who leaves and rejoins the same share MUST NOT regain used allowance.
- **FR-026**: The system MUST limit each user to three concurrent sessions.
- **FR-027**: The system MUST limit join attempts to five per targeted share per network address per hour, whatever code is submitted. After five failures in a row it MUST apply exponential backoff: 30 seconds after the fifth, doubling after each further failure up to one hour. Only a successful join from that address to that share, or 24 hours without an attempt, resets the backoff. Blocked attempts do not increase it. The end of a delay MUST NOT override the hourly limit.
- **FR-028**: The system MUST lock a share against new joins after 20 failed joins across all addresses within one hour, until the sender reauthenticates.
- **FR-029**: Limits MUST hold exactly under concurrent requests and MUST be shared across both delivery methods. Reconnecting or changing method MUST NOT reset them. Every way of starting a session MUST use the same session limit. A refusal MUST say whether waiting can help, and give a retry time only if it can.

#### Operation

- **FR-030**: The system MUST record stream openings, closures with reason, reconnects, replacements, moves to polling, participant timeouts, resynchronisations, direct connections reported and lost, accepted completion reports and refusals by category, and MUST present them in a signaling health view available only to the operator. The form of the view MUST be chosen from research and trial during this feature, and MUST NOT expose an unauthenticated web page in production.
- **FR-031**: Logs and metrics, including web server and proxy access and error logs, MUST NOT contain network addresses, credentials, share codes, raw share or user identifiers, message bodies, connection details or identity claims. Where a share must be traced, only a protected form of its identifier may be logged. Any of these values carried in a web address MUST be kept out of the logs too.
- **FR-032**: The documentation MUST state the expected maximum number of concurrent shares for a given worker allocation, counting both streams and waiting polls, with the measurements and assumptions behind it. It MUST separate people who are waiting or setting up, who each need a place, from those who have stepped back under FR-047, who do not.
- **FR-033**: Streams and waiting polls MUST count towards one capacity limit. When it is reached, the system MUST refuse to hold further connections by either method, state when to retry, and preserve a documented reserve for ordinary requests. A refused client MUST wait for at least the stated time and MUST NOT respond by immediately opening a waiting poll. A newer stream for a session that already holds a place MUST take over that place without needing another. A replaced connection MUST count towards capacity until it has actually closed. If there is no room for both at once, the older one MUST close first while its place is kept for the newer one. Held connections, including those closing, MUST never use the reserve. Each session MUST be limited to 10 stream openings a minute so that rapid replacement cannot use up the reserve.
- **FR-034**: The service MUST validate stream lifetime and request time limits at startup and refuse to start if a permitted stream could outlast the request limit.
- **FR-035**: A runbook MUST cover worker budgeting, stream lifecycle, overload, recovery and the hosting settings to check.
- **FR-036**: The system MUST run without permanently running background processes or a dedicated socket server.
- **FR-037**: The feature MUST provide an integration contract for Phases 003 and 004 covering messages, delivery controls, refusal categories, limits and the principal interface.
- **FR-038**: Changes to stored data MUST be rehearsed on a disposable database through upgrade, rollback and reapplication without losing existing records.
- **FR-039**: The service MUST expose only endpoints on a documented approved list. The automated checks MUST fail if an unlisted endpoint appears, and the list MUST NOT include any file upload or relay endpoint.

#### Leaving, retry and timeout

- **FR-040**: When a participant's connection to the service is lost, the client MUST retry automatically with increasing delays, and the service MUST keep their place in the share for a documented reconnection period. A participant who has stepped back under FR-047 has a longer, documented direct period instead. Returning within it MUST NOT need a new approval. If the period ends, or the participant chooses to leave, the service MUST end their session and any approval or pending request, and tell the other peer. If either approved peer times out or leaves, the pairing ends. The share stays open until it closes or expires, and the sender may approve a new request.
- **FR-041**: A timeout MUST take effect when it falls due, without relying on a background process. If a reconnection, a timeout and a new approval coincide, the outcome MUST be consistent and leave at most one approved receiver.
- **FR-042**: When a session ends, the service MUST release its place in the session limit and any connection it holds. A connection whose client has vanished MUST NOT be held beyond the stream lifetime or polling wait time.

#### Acknowledgement and recovery

- **FR-043**: The service MUST acknowledge a message only after it is durably stored. The client MUST resend an unacknowledged message with the same identifier, using increasing delays, until it is acknowledged, definitely refused, or 2 minutes have passed since it was first sent. This deadline is fixed: waiting requested by the service counts towards it. When it runs out, or a requested wait would pass it, the client MUST stop the exchange, leave if it can, and tell the user. It MUST say that the outcome is unknown if any attempt received no response, and otherwise that the message was not accepted. It MUST NOT skip the message and carry on. Check-ins under FR-048 are the only exception.
- **FR-044**: The recipient's client MUST acknowledge the position it has applied, not merely received. The service MUST send again, in order, every retained message after that position when the client reconnects. An acknowledgement covers everything sent to that recipient up to that position. The service MUST refuse one that is later than anything it has sent to them.
- **FR-045**: A client that detects a gap or cannot apply a message MUST resynchronise. If three recovery attempts in a row fail, it MUST stop with a clear error and leave the share so that the other peer is told. It MUST NOT stall silently.
- **FR-046**: The service MUST accept `transfer_complete` only from the approved receiver, for the current setup attempt, while a transfer is recorded as active. Confirmation by both peers is needed but is not enough. This feature has no real transfers, so only synthetic tests can record one, and every other environment MUST refuse all completion reports. Phases 003 and 004 MUST supply the real rule before completion can be used. The service MUST refuse a stale or early report. A repeated report for the same attempt MUST have no further effect. Closing the share and retiring its code remain in Phase 003.

#### Stepping back

- **FR-047**: An approved peer whose browser has a direct connection MUST be able to report it and give up its held connection, without ending its session or approval. The service MUST accept the report only for the current setup attempt and only after both peers have confirmed it. Each peer steps back by itself. The report is a statement by the client and MUST NOT be treated as proof that a connection exists, that a transfer has begun or that files arrived.
- **FR-048**: A client that has stepped back MUST check in at the interval that the service gives. The answer MUST say whether anything is waiting and whether the client should connect again. A failed or refused check-in MUST NOT stop the client or the direct connection, and the client MUST try again at the next interval. If the session has ended, the client MUST report this without closing the direct connection.
- **FR-049**: When a direct connection is lost, a client MUST be able to report this and return. A report for the current attempt MUST start one new attempt under the existing approval, and both peers MUST confirm again. A report for an earlier attempt MUST change nothing and MUST tell the client to connect again. When a new attempt starts, a peer that had stepped back MUST have a full reconnection period from that moment in which to return. No new attempt starts after completion has been accepted.
- **FR-050**: Check-ins MUST carry only the reported state, the setup attempt and the acknowledged position. The service MUST NOT ask for or record file names, sizes, progress, speed, network addresses or connection details about a direct connection.

### Key Entities

- **Principal**: a verified identity with issuer, subject, expiry, share membership and role. It is a test fixture in this feature and is replaced by real sign-in in Phase 003.
- **Share**: the room in which one exchange takes place. It has an owner, a join code stored only in protected form, an expiry, a state and a lock status.
- **Participant**: a principal's role in one share, as sender or receiver, with the receiver's request status.
- **Session**: one participant's presence in one share. It begins when the participant connects to receive messages or asks to join. Creating or owning a share does not start one, so a user may own more shares than they have sessions. It continues through reconnects, stream replacement and changes of delivery method. It ends when the participant leaves, the request is rejected, the share closes or expires, or the reconnection or direct period in FR-040 passes without contact. A participant who has stepped back still has a session, which counts towards their limit of three. Each peer therefore has its own message and candidate allowance.
- **Signaling message**: a setup message in the standard envelope, unique by share, participant and message identifier.
- **Position**: the service-assigned place in a share's message sequence from which a client resumes.
- **Join attempt record**: the short-lived count used for throttling and locking, held only as long as those limits need it.
- **Operational event**: a redacted record of service behaviour, containing no message content.

### Traceability

| This specification | Governing requirements | Backlog |
|---|---|---|
| FR-001–005, FR-038, FR-046 | PROT-SIG-001, PROT-SIG-002, PROT-SIG-003, PROT-SIG-004, PROT-SIG-005, PROT-SIG-006, PROT-SIG-007, PROT-SIG-008, PROT-SIG-009, PROT-SIG-010, PROT-SIG-011 | S2-D1 |
| FR-006, FR-007, FR-039 | NFR-SEC-001, NFR-SEC-002, NFR-SEC-003, NFR-SEC-004 | S2-D1 |
| FR-009, FR-010, FR-011, FR-034, FR-040–045 | FR-SIG-002, FR-SIG-003, FR-SIG-004, NFR-OPS-002 | S2-D2 |
| FR-008, FR-012–015, FR-037 | FR-SIG-001, FR-SIG-003 | S2-D3 |
| FR-016, FR-017, FR-022, FR-023 | FR-SIG-008, FR-SIG-009 | S2-D4 |
| FR-018, FR-019 | FR-SIG-005, FR-SIG-006, FR-SIG-007, FR-SIG-010 | S2-D5 |
| FR-024–026, FR-029 | FR-SIG-011, FR-SIG-012, FR-SIG-013 | S3-D1 |
| FR-020, FR-021 | FR-SIG-008, FR-SIG-009, PRD Appendix B.1 | S3-D2 |
| FR-027 | PRD §10 join attempts | S3-D3 |
| FR-028 | PRD §10 share lock | S3-D4 |
| FR-047–050 | Owner decision of 2026-12-23; FR-RESUME-013, FR-RESUME-014 and constitution principle II for the new confirmation | S3-D5 |
| FR-030–033, FR-035, FR-036 | NFR-OPS-001, NFR-OPS-003, NFR-OPS-004, NFR-OPS-005 | S3-D5 |

The join limits in FR-027 and FR-028 come from PRD §10 and the constitution. They are in the accepted backlog but have no identifier in the requirements register.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All signaling message types complete in every stream and polling combination, with 100% matching content and authorisation outcomes.
- **SC-002**: In a 15-minute exchange with repeated closures, drops, replacements and moves to polling, no message is missed or applied twice.
- **SC-003**: At the documented capacity, measured separately for streams and polling with requests that use stored share data, 95% of messages arrive within 2 seconds and 95% of ordinary requests complete within 1 second, with no failed ordinary requests.
- **SC-004**: When the network prevents streams and capacity is available, 100% of test clients resume by polling without user action. The provisional target is within 10 seconds.
- **SC-005**: 100% of invalid, unauthorised, oversized and replayed test cases produce the documented outcome, with no unauthorised delivery and no message accepted or applied twice.
- **SC-006**: Every limit admits exactly its permitted number in concurrent tests and refuses the next request.
- **SC-007**: After deliberate overload ends, ordinary requests return to the SC-003 level, with none failing, without manual repair. The provisional target is within 60 seconds.
- **SC-008**: Reported operational counts match induced events exactly, and inspection of logs and metrics finds none of the prohibited values.
- **SC-009**: Following only the runbook, the operator can calculate capacity for a given worker allocation and recover from a rehearsed overload.

- **SC-010**: With 10 pairs stepped back, they hold no connections between them, and three further pairs set up and exchange messages at the SC-003 level.
- **SC-011**: In 100% of tests, a 5-minute service outage ends no stepped-back session and stops no client.
- **SC-012**: In 100% of tests, a lost direct connection leads to exactly one new attempt, whichever peer reports it and whether or not both do so together.

## Assumptions

### Interpretations to confirm

The source documents leave these points open. Each has a working default, and those the owner has confirmed are marked.

- **Session scope** (confirmed by the owner, 2026-12-23): each participant has their own allowance. These limits apply only to setup messages passing through the service, never to file transfer between browsers. Used candidate allowance carries over when a participant rejoins the same share.
- **Join limit key** (confirmed by the owner, 2026-12-23): the PRD says "per share code". This specification counts attempts against the share identifier named in the request, because counting each submitted code separately would let one address guess without limit.
- **Approval outcome**: the PRD shows approval and rejection going only from sender to service. This specification also informs the affected receiver, who otherwise could not proceed.
- **Reconnection period** (confirmed by the owner, 2026-12-23): 2 minutes from the last contact, for either peer. A normal stream closure and reconnect counts as contact. It applies while a peer is waiting or setting up.
- **Direct period** (confirmed by the owner as a starting value, 2026-12-23): 10 minutes from the last check-in, with a check-in every 60 seconds. A longer period tolerates outages and sleeping devices but takes longer to free the place of someone who vanished. Phases 004 and 005 must test it with long transfers, hidden tabs and suspended devices.
- **Failed join**: a failed join names an existing share but is refused because its code is wrong, expired or retired. Attempts already blocked by throttling are not counted again.
- **Reauthentication after lockout**: the sender, as owner, must reauthenticate. Tests simulate this with a fresh principal, and Phase 003 repeats the check with real sign-in.
- **Recovery times** (kept provisional by the owner, 2026-12-23): the 10-second and 60-second targets in SC-004 and SC-007 are measured and reported. Missing one does not fail acceptance by itself, but the owner must review the result. Automatic recovery is still required. The SC-003 times are the approved Phase 001 thresholds.

### Constraints and dependencies

- The [constitution](../../.specify/memory/constitution.md) takes precedence and fixes the two delivery methods, stream lifetime, size limits and abuse limits. It also fixes the technology choices and a 60-second request limit, which planning must follow.
- The owner accepted Phase 001 for local development on 2026-12-22, as recorded in the [decision history](../../Devdocs/Sprint01/reviews.md). Completing this feature does not approve deployment or release.
- Acceptance runs the real application, not the Phase 001 test fixture, in a local container profile with several request workers and one disposable MariaDB database shared by them all. SC-002, SC-003 and SC-006 cannot be shown with a single-process development server or a private in-memory database. This profile does not exist yet and must be built.
- Acceptance also needs a local encrypted endpoint with a test-only certificate to prove FR-006. Neither Phase 001 profile has one. Test keys must not be committed or packaged.
- The [hosting study](../../Devdocs/Sprint01/evidence/H1.md) figures are test assumptions, not product capacity. The selected host must be measured before deployment.
- The principal interface follows [ADR 006](../../Devdocs/adr/006-boundaries.md). The choice of identity provider remains deferred to Phase 003.
- Testing of tab and stream behaviour is deferred to implementation. It must cover several tabs, separate browsers, simultaneous opening, a closed connected tab and polling only.
- Planning must set the message retention period, retry delays, polling wait time, minimum polling interval and capacity retry time. Retention must exceed the longest normal reconnect gap.
- Only synthetic data is used. Production retention periods must be agreed before real data is collected, as [ADR 011](../../Devdocs/adr/011-privacy.md) requires.
- Where the sprint plan mentions ordering guards, the phase document takes precedence: message fields provide no ordering guarantee.
