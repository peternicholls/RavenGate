# Acceptance run in a fresh copy

Tasks T096 and T113. On 2026-12-23, after stepping back was added, the [quickstart](../../../specs/002-signaling-control-plane/quickstart.md) was followed in a new copy of the repository, with nothing carried over from the working folder.

## Results

| Command | Result |
|---|---|
| `scripts/ci-local.sh` | Pass: 89 client tests, 228 PHP tests on SQLite, type check, build, endpoint list and artifact check |
| `scripts/acceptance-local.sh up` | Ready |
| `curl … https://localhost:8443/up` | 200 |
| `curl -i http://localhost:8880/signal/poll` | 403 `insecure_transport` |
| `test exchange` | 22 PHP tests and 8 browser tests passed |
| `test continuity` | 92 PHP tests and 28 browser tests passed |
| `test validation` | 57 PHP tests passed |
| `test limits` | 32 PHP tests passed |
| `test operations` | 22 PHP tests passed; no private value found in logs; an exchange carried on after the application and database were restarted; stepped-back people kept their places through a 5-minute outage |
| `test all` | 254 PHP tests on MariaDB, none skipped; 36 browser tests, 18 each in Chrome and Firefox |
| `soak` | Not repeated in the copy. Passed in the working folder: [continuity.md](continuity.md) |
| `load` | Not repeated in the copy. Passed in the working folder: [capacity.md](capacity.md) |
| `scripts/acceptance-local.sh down` | Containers, database and certificate removed |

`test all` also runs the sign-in, encryption, protocol and redaction tests, which are in none of the smaller groups.

**Moving to polling (SC-004, provisional target 10 seconds):** about 1.1 seconds when streams are refused and 9.2 seconds when they open but stay silent. The second is close to the target.

## Order of events

1. All checks, including `soak` and `load`, passed in the working folder.
2. Everything except `soak` and `load` was then repeated in the fresh copy. `test all` had one failure among 36 browser tests: "a second browser takes over from one that had stepped back", in Firefox. The client behaved correctly. The test waited for a status that is shown only briefly.
3. The test was corrected and passed 20 times in a row, 10 in each browser. `test all` was repeated in full and passed. That is the result shown.

An earlier acceptance run, before stepping back was added, found that the type check relied on a package in the author's home folder. `@types/node` was then added to the project.

## Versions

| | |
|---|---|
| Computer | Apple M2 Ultra, macOS 27.3.1, Docker 29.10.2 |
| Service | PHP 8.4.29, Laravel 13.49.0, MariaDB 11.8.10, nginx 1.31.11 |
| Local tools | PHP 8.6.1, Composer 2.11.4, Node 26.15.1, npm 11.21.3 |
| Frontend | SvelteKit 3.6.0, Svelte 5.63.0, Vite 8.4.5, TypeScript 6.0.3, Playwright 1.66.1 |

Source snapshot: git tree `5bda03ead69644c32fce03f8879fc87dc573f286`. The fresh copy has not been repeated since then.

## After the independent review

The browser client was corrected after this run, in response to the [independent review](../independent-review.md). The server code did not change. These were repeated in the working folder on 2026-12-23:

| Check | Result |
|---|---|
| `scripts/ci-local.sh` | Pass: 103 frontend tests, 228 PHP tests on SQLite, and the other checks above |
| PHP tests on MariaDB | 254 passed, none skipped |
| Browser tests | 36 passed. The takeover test was then extended, and passed in both browsers. |
| `soak` | Passed: [continuity.md](continuity.md) |
| `load`, overload parts only | Passed: [capacity.md](capacity.md#repeated-with-a-stricter-check) |

On 2026-12-26 the fixes were checked again, and one more was made: an offer that fails after another tab has taken over no longer ends the share. After that change:

| Check | Result |
|---|---|
| `scripts/ci-local.sh` | Pass: 104 frontend tests and 228 PHP tests on SQLite |
| Browser tests | 36 passed |
| `load --trial` | Passed. This checks the script only, and is not evidence of capacity. |

PHP tests on MariaDB (254 passed) and the two overloads in the load profile were also repeated that day, before the change. The 15-minute `soak` was not repeated.
