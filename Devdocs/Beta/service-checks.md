# Local signaling service checks

**26 December 2026** · These are tests of connection setup, control messages and recovery. Timing for real file bytes is in the [transfer evidence](../../specs/004-direct-transfer/evidence.md).

## Sustained load

The [recorded output](evidence/signaling-load.json) comes from the unshortened [load profile](../../scripts/signaling-load.py) against a separate eight-worker PHP-FPM and MariaDB installation. It uses synthetic principals and simulates both confirmations. It holds six setup requests and reserves two workers for short requests. The first attempt had left verification pending across the ten-minute comparison deadline. It correctly timed out and was discarded. The corrected clients confirm both sides while keeping the setup channels busy. Service deadlines were unchanged.

| Transport | Measured time | Messages delivered | Missing or repeated | 95th percentile delivery | Slowest delivery |
|---|---:|---:|---:|---:|---:|
| Server-sent events | 15 min | 1,080 | 0 | 270 ms | 331.5 ms |
| Long polling | 15 min | 1,080 | 0 | 272.4 ms | 306.5 ms |
| New streams during direct check-ins | 5 min | 360 | 0 | 262 ms | 279.2 ms |

Neither 15-minute measurement had a failed or unanswered short request. Each sustained test had an extra minute of warm-up. In the final test, twenty simulated participants reported direct connections, released all their held requests and made 148 successful check-ins while six more participants were admitted.

Three one-minute overload trials added eight clients. The service refused 45 additional connection requests during streaming, 46 during polling and 476 with aggressive retries. The six-place ceiling held. All three passed the recovery test from the first observation window after the overload ended. The reported zero-second start of the first qualifying window is a sampling result.

For this configuration, eight workers minus two reserved workers leaves six simultaneous setup requests. Two active participants per setup gives three pairs in the simple case. Pending recipients, shared hosting limits and other traffic reduce available capacity. Already connected participants normally check in without occupying a permanent slot. These figures are local measurements. The target deployment needs its own worker budget and the [owner's T090 exercise](../Phase002/reviews.md).

## Application and interruption checks

The independent acceptance stack ran PHP 8.4.29 with MariaDB. All 281 unit, feature and concurrency tests passed with 8,690 assertions. The Chrome and Firefox signaling suite passed 36 cases in 4.8 minutes. A further operations run passed 22 cases with 917 assertions. The log exercise found no injected marker or network address in the inspected test logs and stored events. The [restart exercise](../../scripts/check-signaling-restart.py) tested a service restart and a separate 300-second application and database outage. Both synthetic participants retained their places, and one fresh negotiation started. This qualifies signaling continuity. The checked file recovery tests are [reported separately](../../specs/005-durable-recovery/evidence.md).

The [15-minute browser soak](evidence/signaling-soak.json) introduced 75 interruptions. Each participant sent 181 messages. The two receiving clients applied all 362 messages in order with no missed or duplicate delivery. The [test](../../frontend/e2e/soak.spec.ts) ran 15 cycles of short network loss, stream cuts, lost replies, temporarily blocked streams and page refreshes. It used the isolated synthetic acceptance profile on port 8443. The test stack was removed afterwards.

## Reproduce

From a clean test checkout, install the locked dependencies. Start Docker Desktop and use the [acceptance runner](../../scripts/acceptance-local.sh). It runs on its own ports and has its own disposable data. Run the following commands sequentially. The operations exercise deliberately interrupts its application and database. The full load profile takes about 46 minutes.

```sh
scripts/acceptance-local.sh up
scripts/acceptance-local.sh test all
scripts/acceptance-local.sh test operations
scripts/acceptance-local.sh soak 15
scripts/acceptance-local.sh load
scripts/acceptance-local.sh down
```

The measured load snapshot contained 638 files. Its sorted source checksum inventory had SHA-256 `85243ed4b2452708d250e6a4d3c230967b91bce713a333f0df3466544c3ace4c`. The later 671-file acceptance snapshot had inventory SHA-256 `1ea0e5653aabdf95e04dd90d00adeb835beaac41018e45ba8b11e439a316e356`. The signaling service and load program match in both. Later changes include browser presentation, transfer diagnostics, a friendly sign-in rate-limit page, test fixtures and a blank line in the share controller. The 671-file snapshot matches the signaling code in the candidate. A later static build adjustment kept the symbol font external to the CSS, on the same origin. Mock-provider tests and further test-only rehearsal utilities are outside that snapshot.
