# Capacity, speed and recovery

Tasks T088 and T111, for FR-032, SC-003, SC-007 and SC-010. Run on 2026-12-23 with `scripts/acceptance-local.sh load` and the fixed [load profile](../../../specs/002-signaling-control-plane/research.md#r15-load-profile).

**Supported: 3 shares setting up at the same time with 8 PHP workers, 2 of them kept free.** Until its browsers are connected directly, each share holds two connections, by stream or by polling: (8 − 2) ÷ 2 = 3. After that a share holds none, so running transfers do not count.

Three shares leave no spare place. One more connected person, such as someone waiting for approval, would start the competition for places described under [Overload](#overload). This follows from the design and was not measured.

**While the service is over capacity, setup messages between connected people can be badly delayed.** See [Overload](#overload).

## At capacity: 3 shares, 6 people, 15 minutes for each method

| | Target | Streams | Polling |
|---|---|---|---|
| Messages: 95% arrived within | 2,000 ms | 266 ms | 269 ms |
| Slowest message | | 290 ms | 288 ms |
| Messages sent / missing / repeated | none missing | 1,080 / 0 / 0 | 1,080 / 0 / 0 |
| Ordinary requests using stored data: 95% within | 1,000 ms | 23 ms | 21 ms |
| Ordinary requests using stored data: sent / failed | none failed | 2,700 / 0 | 2,700 / 0 |
| `/up` requests: 95% within; sent / failed | none failed | 17 ms; 2,700 / 0 | 15 ms; 2,700 / 0 |
| Most connections held at once | 6 | 6 | 6 |
| Most workers busy at once | 8 exist | 8 | 8 |

SC-003 is met for both methods.

## While ten pairs are connected directly

Ten pairs confirmed, reported a direct connection and stepped back. Three new shares then ran as above, by stream, for 5 minutes.

| | Target | Result |
|---|---|---|
| Connections held by the 20 stepped-back clients | 0 | 0 |
| Their check-ins: sent / failed | none failed | 148 / 0 |
| New clients refused a connection | 0 | 0 |
| New shares, messages: 95% arrived within; slowest | 2,000 ms | 266 ms; 284 ms |
| New shares, messages: sent / missing / repeated | none missing | 360 / 0 / 0 |
| New shares, requests using stored data: 95% within; sent / failed | 1,000 ms | 22 ms; 900 / 0 |

SC-010 is met. More than ten pairs was not measured. Each check-in is one short request a minute.

## Overload

Three shares ran as above. Eight more clients then asked for connections for 60 seconds. This was run three times on 2026-12-23: twice before stepping back was added, and once with the finished version.

| | Finished version: extra clients ask again every second | Earlier version: the same | Earlier version: extra clients wait as told |
|---|---|---|---|
| Connections refused | 476 | 446 | 41 |
| Ordinary requests failed | 0 | 0 | 0 |
| Ordinary requests using stored data: 95% within | 21 ms | 18 ms | 18 ms |
| Recovery time (provisional target 60 s) | 0 s | 0 s | 0 s |
| Messages missing | 0 | 0 | 0 |
| **Messages between the connected people: 95% arrived within** | 0.27 s | **22 s** | **31 s** |
| **Slowest message** | 0.28 s | **37 s** | **46 s** |

- **The finished version is not better here.** The rules for competing for places have not changed. In that run nobody took a place in the moment when a connected person's stream was renewed. In the earlier runs somebody did. Plan for the slower results.
- Clients that ask every second are harsher than the load profile describes, because they ignore the stated wait. The third run used a temporary copy of the script with that one change.
- Recovery is 0 seconds because ordinary requests never slowed down. It covers ordinary requests only. How long messages took to return to normal speed was not measured.
- 46 seconds is the slowest seen in a 60-second overload, not a maximum. A longer overload could delay messages for longer, and a message not delivered within 10 minutes expires. Setup must then start again.
- **Why messages were delayed:** every stream ends after 25–55 seconds. The person then competes for a place with everyone who is waiting. If someone else takes it, they wait 10–15 seconds or more before trying again. The design documents describe this behaviour. In these runs nothing was lost, and nobody lost their place in the share.
- SC-007 covers ordinary requests only, so it is met. The delay is a question for the owner in [reviews.md](../reviews.md).

### Repeated with a stricter check

The [independent review](../independent-review.md) found that the recovery check could pass without counting requests that never got an answer. It also found that the load profile's patient clients, and people connected by polling, had not been tested in this way. Both were corrected on 2026-12-23, and the overloads were run again.

| | Connected by stream; extra clients wait as told | Connected by polling; extra clients wait as told | Connected by stream; extra clients ask every second |
|---|---|---|---|
| Connections refused | 45 | 44 | 481 |
| Ordinary requests in the 30 seconds after the overload: due / unanswered / failed | 216 / 0 / 0 | 216 / 0 / 0 | 216 / 0 / 0 |
| Of those using stored data: slowest | 20.5 ms | 18.3 ms | 15.9 ms |
| Recovery time (provisional target 60 s) | 0 s | 0 s | 0 s |
| Messages between the connected people during the overload: slowest / missing | 0.27 s / 0 | 0.27 s / 0 | 0.27 s / 0 |

- The first two runs follow the load profile. The third is harsher, and is the runbook's practice.
- **No message was delayed in these three runs, but the rules have not changed.** Still plan for the slower results in the first table.
- These runs used the server code named below, and a load script changed after commit `84fb928`.

## Assumptions and limits

- One computer: Apple M2 Ultra, Docker with 24 processors and 34 GB of memory. Other unrelated containers were running but nearly idle.
- Synthetic data. The clients ran on the same computer, so there was no network delay.
- Only 8 workers with 2 kept free was measured. Other combinations are calculated.
- **This is not evidence for a production host.** Measure the chosen host before deployment.

Source snapshot: git tree `5bda03ead69644c32fce03f8879fc87dc573f286`. Since then only documents and one browser test have changed. The two earlier overload runs used tree `b579d088186996679a867be753285ea62f675761`.
