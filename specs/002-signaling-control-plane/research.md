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

- **Decision**: Keep one connection record per session with a random token. A new stream replaces the token inside a transaction. The older request sees the change within 250 ms, sends `replaced` and ends.
- **Rationale**: Workers share only the database. In the probe, six simultaneous streams settled to one in each of five runs, with the others closing in about 0.2 seconds.
- **Alternatives**: Browser coordination alone fails because separate browser profiles both connected. File locks depend on one host and a suitable file system.

## R4. Several tabs

- **Decision**: Tabs in one browser elect a leader with Web Locks and share messages through BroadcastChannel. If either is missing, each tab connects and the service enforces the limit.
- **Rationale**: In the probe another tab took over within 5–12 ms and no messages were lost.
- **Alternatives**: A higher or user-set stream limit was rejected for version 1. It needs a constitution change and server workers, not user bandwidth, are the scarce resource.

## R5. Polling

- **Decision**: A poll waits up to 8 seconds. Only one connection per session is held. Other polls return at once and ask the client to wait 2 seconds.
- **Rationale**: 8 seconds matches H1. A closed poll kept its worker for 7.5 seconds in the probe, so the wait also bounds waste. Making new polls cancel old ones would let tabs cancel each other repeatedly.
- **Alternatives**: Longer waits hold vanished connections longer. Shorter waits increase request volume.

## R6. Capacity

- **Decision**: Count streams and waiting polls together against `W − R`. At the limit, refuse a stream with 503 and a retry time. Answer a poll at once with any waiting messages and a retry time. Use 10 seconds plus up to 5 seconds of random delay.
- **Rationale**: Eight held polls from one user delayed another request by 7.4 seconds. Both methods use the same workers.
- **Alternatives**: Limiting streams only moves the overload to polling.

## R7. Acknowledgement and recovery

- **Decision**: The success response is the service's acknowledgement and is sent after commit. The client sends its last applied position with every request, and sends a `ping` if 10 seconds pass with something unacknowledged. Retries start at 0.5 seconds, double to 15 seconds, vary randomly by 20% and keep the same `msg_id`.
- **Rationale**: This gives ordered delivery, retry and duplicate removal, similar to TCP, across separate requests and workers.
- **Alternatives**: Relying on TCP alone does not survive reconnects or show that a message was applied. Acknowledging each message separately would use up the message allowance.
- **Files**: Phase 004 covers chunk acknowledgement, resending and whole-file hashes. Phase 005 covers resume.

## R8. Retention and duplicates

- **Decision**: Keep messages for 10 minutes and accepted identifiers for the life of the share. Record the highest position trimmed for each session.
- **Rationale**: 10 minutes exceeds the 2-minute reconnection period. The trimmed position shows exactly when a client, including one with no position, has missed something.
- **Alternatives**: Comparing with the oldest retained message causes false alarms when the trimmed messages were for the other peer. H1 also missed clients starting from zero.

## R9. Restarting unfinished setup

- **Decision**: Give each share a negotiation number, included in connection and comparison messages. A resynchronisation before both peers have positively confirmed the comparison code raises the number once and sends `restart` to both. Extra polls from other tabs never cause a restart.
- **Rationale**: Late messages from an old attempt are refused instead of corrupting the new one. If both peers resynchronise together, the number rises once because no new offer has been accepted yet.
- **Alternatives**: Inferring old messages from connection details would require the service to interpret their content.

## R10. Limits

- **Decision**: Count the last 60 seconds of accepted messages from stored identifiers. Store candidate use against the participant, not the session. Store join attempts by protected share and address values.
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

## Open items

| Item | Owner decision needed | Working default |
|---|---|---|
| Join limit key | Confirm per share | Per share |
| Health view form | After the trial | Server command |
| Production host and database version | Before deployment | None |
