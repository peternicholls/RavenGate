# Research: Signaling Control Plane

Inputs: the [specification](spec.md), the constitution, ADRs 001, 002, 006, 008 and 011, the [H1 study](../../Devdocs/Sprint01/evidence/H1.md), and local probes run on 2026-12-23.

The probes used a modified, disposable copy of the H1 fixture. They informed these decisions but are not acceptance evidence.

## R1. Database

- **Decision**: MariaDB 11.8 LTS, using InnoDB row locks. Use Laravel's `mariadb` driver.
- **Rationale**: The owner chose MariaDB. Limits and approvals need locking that works across workers. 11.8 is a long-term release with community support [until June 2028](https://endoflife.date/mariadb).
- **Alternatives**: 12.3 LTS is newer and supported for longer, but hosts are less likely to offer it yet. SQLite allows one writer at a time and is kept for unit tests only.

## R2. Browser stream

- **Decision**: Read the event stream with `fetch` rather than the built-in `EventSource`.
- **Rationale**: `EventSource` cannot send custom headers, reconnects by itself, and tracks the last event received rather than applied. This feature needs a principal header, controlled retry and acknowledgement of applied messages.
- **Alternatives**: `EventSource` with identifiers in the address would expose them to logs. A third-party library adds a dependency for a small parser.

## R3. Enforcing one stream

- **Decision**: Allow one current connection record per session, identified by a random token. A new stream replaces the token inside a transaction. The older request sees the change within 250 ms, sends `replaced` and ends.
- **Rationale**: Workers share only the database. In the probe, six simultaneous streams settled to one in each of five runs, with the others closing in about 0.2 seconds.
- **Alternatives**: Browser coordination alone fails because separate browser profiles both connected. File locks depend on one host and a suitable file system.

## R4. Several tabs

- **Decision**: Tabs in one browser elect a leader with Web Locks and share messages through BroadcastChannel. If either is missing, each tab connects and the service enforces the limit.
- **Limit**: The direct connection belongs to one tab and closes with it. A tab that takes over after setup has started must begin a new attempt.
- **Rationale**: In the probe another tab took over within 5–12 ms and no messages were lost.
- **Alternatives**: A higher or user-set stream limit was rejected for version 1. It needs a constitution change and server workers, not user bandwidth, are the scarce resource.

## R5. Polling

- **Decision**: A poll waits up to 8 seconds. Only one connection per session is held. Other polls return at once and ask the client to wait 2 seconds.
- **Rationale**: 8 seconds matches H1. A closed poll kept its worker for 7.5 seconds in the probe, so the wait also bounds waste. Making new polls cancel old ones would let tabs cancel each other repeatedly.
- **Alternatives**: Longer waits hold vanished connections longer. Shorter waits increase request volume.

## R6. Capacity

- **Decision**: Count streams and waiting polls together against `W − R`. At the limit, refuse a stream with 503 and a retry time. Answer a poll at once with any waiting messages and a retry time. Use 10 seconds plus up to 5 seconds of random delay.
- **Replacement**: Count every held request until its worker has finished, including replaced ones. If there is no room for both, the older request closes first and a short-lived claim keeps the place. The reserve is then never used for replacement, even if every session replaces its stream together. This can delay a takeover by about 1 second at full capacity. Ten openings a minute per session is well above normal use of two or three.
- **Rationale**: Eight held polls from one user delayed another request by 7.4 seconds. Both methods use the same workers.
- **Alternatives**: Limiting streams only moves the overload to polling. Letting the reserve absorb closing streams fails when several replacements happen together.

## R7. Acknowledgement and recovery

- **Decision**: The success response is the service's acknowledgement and is sent after commit. The client sends its last applied position with every request, and sends a `ping` if 10 seconds pass with something unacknowledged. Retries start at 0.5 seconds, double to 15 seconds, vary randomly by 20%, keep the same `msg_id` and stop 2 minutes after the first send, including any wait the service asks for. This matches the period for which the service keeps a participant's place. The service accepts once, may deliver more than once, and the client applies once.
- **Rationale**: This gives ordered delivery, retry and duplicate removal, similar to TCP, across separate requests and workers.
- **Alternatives**: Relying on TCP alone does not survive reconnects or show that a message was applied. Acknowledging each message separately would use up the message allowance.
- **Files**: Phase 004 covers chunk acknowledgement, resending and whole-file hashes. Phase 005 covers resume.

## R8. Retention and duplicates

- **Decision**: Keep messages for 10 minutes and accepted identifiers for the life of the share. Record the highest position trimmed for each session. Treat the 10-minute delivery limit and physical removal as separate guarantees.
- **Rationale**: 10 minutes exceeds the 2-minute reconnection period. The trimmed position shows exactly when a client, including one with no position, has missed something.
- **Alternatives**: Comparing with the oldest retained message causes false alarms when the trimmed messages were for the other peer. H1 also missed clients starting from zero.

## R9. Restarting unfinished setup

- **Decision**: Give each share a negotiation number, included in connection and comparison messages. A recovering peer raises the number only if it has already used the current attempt. Otherwise it joins the current attempt from its beginning. The number goes in a header for `transfer_complete`, whose payload the PRD fixes as empty. Extra polls from other tabs never cause a restart.
- **Rationale**: Late messages from an old attempt are refused instead of corrupting the new one. If both peers recover together, the second has not used the attempt that the first created, so the number rises once.
- **Alternatives**: Inferring old messages from connection details would require the service to interpret their content.

## R10. Limits

- **Decision**: Count the last 60 seconds of accepted messages from stored identifiers. Store candidate use against the participant, not the session. Store join attempts by protected share and address values, with exponential backoff as the constitution requires.
- **Rationale**: A rolling count avoids 120 messages passing around a fixed minute boundary. Unknown shares are throttled in the same way as real ones, so the response does not reveal which exist.
- **Alternatives**: Laravel's cache-based limiter is not tied to the same transaction as the message.

## R11. Clock and timeouts

- **Decision**: Use the application clock through one injected service. Workers on a host share it. Store UTC times with microseconds.
- **Rationale**: Tests can control time. Timeouts can be calculated when needed without a scheduler.
- **Alternatives**: Database time is harder to control in tests. It should be reconsidered if several application servers are used.

## R12. Encryption and local address

- **Decision**: nginx provides one local HTTPS address for the API and the frontend. A script creates a short-lived test certificate outside version control. The port without encryption returns a refusal.
- **Rationale**: For acceptance, nginx passes page requests to the Vite development server, because the test page is excluded from production builds. One address avoids cross-origin rules and matches production more closely. A redirect could encourage clients to send credentials unencrypted first.
- **Alternatives**: Trusting a forwarded-protocol header from any client would be unsafe.

## R13. Logs

- **Decision**: Send identifiers in headers or the body, never in the address. Use an nginx access format with method, route group, status and duration only. Set nginx error logging to its highest threshold and turn off the PHP-FPM access log and the MariaDB general and slow query logs.
- **Rationale**: H1 logs contained addresses and identifiers. nginx adds the client address and request line to request-related errors, and no open-source setting to change that format was found.
- **Alternatives**: Removing values after they are written leaves a window of exposure.

## R14. Health view

- **Decision**: Build one query service for the figures first. Then trial a server command and a local-only page with the owner, record the findings and keep one.
- **Rationale**: The owner has not chosen a form and asked for research. The query service is needed either way.
- **Constraint**: No unauthenticated page may exist in production. The command is the fallback if the trial is inconclusive.

## R15. Load profile

- **Decision**: Use the fixed profile below for SC-003 and SC-007, and repeat it unchanged for each delivery method.

| Item | Value |
|---|---|
| Workers | 8, with 2 reserved |
| Shares and clients | 3 shares, 6 clients, all on one delivery method |
| Setup | Each share completes approval and exchanges an offer and answer of 6–8 KB |
| Signaling messages | Each client sends one `ice_candidate` message every 5 seconds, holding one 400–512 byte candidate |
| Ordinary requests with stored data | Each client sends one `ping` every 2 seconds |
| Ordinary requests without stored data | Each client requests `/up` every 2 seconds; reported separately |
| Duration | 60 seconds of warm-up, then 15 minutes measured |
| Message time | From starting the send to the receiving client getting the item, on one computer's clock |
| Request time | From starting the request to receiving the full response |
| Percentile | Nearest-rank 95th percentile over all measured samples, with no outliers removed |
| Failures | Timeout after 10 seconds. Any failure or missing message fails SC-003. |
| Overload | Start again with 3 new shares at the same load, so candidate allowances are unused. After 60 seconds, 8 more clients in 4 shares ask for connections for 60 seconds, half by each method. |
| Recovery | Starts when the extra clients stop. A 10-second period qualifies only if every ordinary request started in it succeeds and those using stored data meet the SC-003 time. Recovery needs three qualifying periods in a row. Report the time from the stop to the start of the first. No recovery within 5 minutes is a failure. |
| Stepped-back stage | Start again with 10 pairs that have confirmed and reported direct connections. Then start 3 new shares at the load above, warm up for 60 seconds and measure for 5 minutes, by stream only. The 20 stepped-back clients must hold no connections, and the new shares must meet SC-003. |

- **Rationale**: This follows the H1 message rate, share count and thresholds, and adds stored data. Each client sends 42 messages a minute and at most 192 candidates in 16 minutes, so the abuse limits are not what is being measured.
- **Alternatives**: Heavier traffic would exceed the fixed limits. Testing `/up` alone, as H1 did with its health check, would miss the database.
- **Also recorded**: Peak busy workers, and the peak number of held and closing connections, which must not exceed 6.

## R16. Stepping back after a direct connection

- **Decision**: A browser with a direct connection reports it in a header on `ping`, closes its server connection and then sends the same `ping` every 60 seconds. The service keeps its session for 10 minutes after each one. If the direct connection is lost, either browser reports this and one new attempt starts.
- **Rationale**: The owner wants the service to broker the connection and then step back. Holding two workers for a transfer that may last hours would limit an 8-worker host to 3 transfers. A `ping` is already the PRD's keepalive, is counted by the message limit and is safe to repeat. The interval is below the 2-minute reconnection period so that a quiet peer learns of a new attempt in time.
- **Alternatives**:
  - A new message type was rejected because PRD §4.3 fixes the list.
  - A new endpoint would need its own limit, checks and approval for no benefit.
  - Stopping contact entirely would leave the service unable to tell a long transfer from a vanished pair. It could not free the approval, or pass on completion.
  - Waiting for both browsers to report before either steps back needs another notice. A data channel opens only when both ends are connected, so each can step back alone.
  - Timings that adapt to network quality can come later. The service already tells the client when to check in next, so it could change the interval without a new client.
- **Limit**: The service cannot see the direct connection. It knows only what each browser reports.
- **Effect on overload**: Fewer people compete for places, because only those waiting or setting up need one. They can still delay each other when the service is full.

## Open items

| Item | Owner decision needed | Working default |
|---|---|---|
| Recovery targets of 10 and 60 seconds | After measurement | Provisional; reported, not pass or fail |
| Production host and database version | Before deployment | None |
