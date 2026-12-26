# Security review: signaling service

Task T095. Reviewed on 2026-12-23 in the local acceptance environment, with synthetic data.

**Result: no critical or high findings. Four medium findings must be settled before deployment or real data.**

This review was made by the same AI assistant that wrote the code. It is not independent. An independent review is advisable before deployment.

## Findings

| # | Severity | Finding | What limits it now | Needed |
|---|---|---|---|---|
| 1 | Medium | Every refusal is stored as an event, including those with no sign-in, and events are never removed. One client caused 155 a second, so anyone could fill the database. | Local use only. Each row is small and holds no private value. | Before deployment: agree how long to keep events, remove older ones in `signal:prune`, and limit requests by address at the web server |
| 2 | Medium | Requests that are answered at once have no overall limit. These are refused requests, extra polls and repeated `share_created` messages. They could keep the free workers busy. | Held connections can never use the reserve. Accepted messages in a session are limited to 60 a minute. | Before deployment: limit requests by address at the web server |
| 3 | Medium | Records of ended shares, and protected identities, are never removed | They hold no message content, address or readable identity | Before real data: agree a period, as R012 already requires |
| 4 | Medium | When every place is taken, people who are still setting up compete for a place each time their stream ends. A few signed-in clients can therefore delay setup messages between approved pairs. The slowest took 46 s in a 60-second overload. | People who have stepped back need no place, so this no longer affects running transfers. Ordinary requests are not affected, and nothing was lost in the tests. | Before deployment: measure on the chosen host, and decide whether approved pairs should keep a place while they set up |
| 5 | Low | Someone with many addresses, as is common with IPv6, avoids the five-attempts limit | The share locks after 20 failures from all addresses together. A code has 50 random bits. | Consider counting IPv6 addresses by network |
| 6 | Low | Someone with sign-in for a share could lock it on purpose with 20 wrong codes from four or more addresses | The approved pair is not affected. The sender unlocks it by signing in again. | Phase 003 decides who can get a principal for a share |
| 7 | Low | Messages, which contain network addresses, are readable in the database for up to 25 minutes, and longer in backups | Never delivered after 10 minutes. Removed by requests and by the scheduled clean-up. | Schedule `signal:prune`. Leave `signal_messages` out of backups. |
| 8 | Low | Behind a proxy, all visitors would share one address and one join limit | Not the case locally | [Runbook](../../runbooks/signaling.md#5-host-settings-to-check) |
| 9 | Low | The health figures leave out requests refused by nginx itself: unencrypted ones, and those over 64 KB | They never reach the application | None. Use the web server log. |

## Stepping back

Task T112, on the same day, for the code that lets connected people leave the service. No new medium, high or critical finding.

| Risk | What was tried or read | Result |
|---|---|---|
| False `connected` report | Sent by a stranger, a receiver who is not approved, someone with sign-in for another share, and approved people before both had confirmed | Refused each time |
| What a false report gains | An approved person can claim a direct connection that does not exist | Low. It keeps their own place for 10 minutes instead of 2, holds no connection, and still counts towards their three shares. The other person may wait 10 minutes to be told that they have gone, but can leave at any time. The report opens no gate and proves no transfer. |
| Repeated `lost` reports | One person sent an offer and then a loss, as fast as possible | 29 new attempts, then stopped by the limit of 60 messages a minute. An attempt that this person has not used cannot be reported lost. Ordinary requests took at most 6 ms meanwhile. Only the other person in the share is affected. |
| Late or repeated news | Reports for earlier and future attempts; both people reporting at once | Earlier: no effect. Future: refused. Together: one new attempt. |
| Invalid header values | Wrong case, empty, zero, negative and exponent values; the header on another message | `malformed` |
| Private data | Marked values in both headers, then a search of all logs and stored events | None found |
| Extra knowledge gained by the service | Fields stored for a report | A time and an attempt number. Nothing about the transfer or its files. |

## What was checked

| Area | Checks | Result |
|---|---|---|
| Access | No, invalid, altered and expired sign-in on every route; another user; another share; wrong role; receiver not yet approved; expiry during a stream or poll | Refused each time, with nothing delivered |
| Guessing which shares exist | Unknown share compared with someone else's share | Same answer. Response times were not compared. |
| Test sign-in in production | Tried to start the service | It refuses to start |
| Encryption | Plain HTTP, and headers that claim encryption | Refused |
| Other websites | Request with a foreign `Origin` | No cross-origin permission is given. Sign-in uses a header, not a cookie, so another site cannot send it. |
| Limits | Exact limits under simultaneous requests, on MariaDB with separate processes | Each admitted exactly its number |
| Join codes | Guessing, delay, lock and unlock; how codes are stored and compared | As specified. Codes are stored only as keyed hashes and compared in constant time. |
| Replay | The same identifier sent at the same moment and after reconnecting, with the same and different content | Accepted once |
| Rapid stream replacement | 25 streams opened at once by one person, with ordinary requests alongside | 6 opened, 15 refused by the 10-a-minute limit and 4 told to wait. The slowest ordinary request took 0.13 s. |
| Everyone replacing at once | Six people at full capacity (`CapacityTest`) | Never more than six held, and all six new streams succeeded |
| Logs and stored events | Marked values sent by every route, then searched for in the web, PHP and application logs and the event table | None found |
| Error messages | Invalid input and internal errors | No submitted content or internal detail in any answer |
| Known weaknesses in packages | `composer audit`, `npm audit` | None reported |

## Planned threats

From the [Phase 001 list](../../Sprint01/threats.md). T06, T07 and T10 belong to later phases.

| Threat | Covered by |
|---|---|
| T01 Interception or change | Encryption is required, and each message goes to one session. Comparison codes arrive in Phase 003. |
| T02 Misuse of a join code | Join limits, lock, expiry and one approved receiver |
| T03 Replay | Unique identifiers kept until the share ends |
| T04 Impersonation | Checks on every request. Real sign-in arrives in Phase 003. |
| T05 Using up workers | Capacity limit and reserve. See findings 1, 2 and 4. |
| T08 Races and reopened shares | One transaction order, tested with separate processes |
| T09 Private data in logs | Only listed fields are written |
| T11 Relay or storage of files | [boundaries.md](boundaries.md) |

No production host, proxy or real sign-in was tested.
