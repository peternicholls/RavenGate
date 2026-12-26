# How should the operator see service health?

**Status: the owner chose the server command on 2026-12-23.** It is written in PHP and gets its figures from [HealthReport.php](../../backend/app/Signaling/HealthReport.php):

```bash
php artisan signal:health
```

The trial web page has been removed. A browser dashboard is wanted later; see the decision below.

## Comparison

| | A. Server command | B. Web page |
|---|---|---|
| Who can see it | Anyone who can already run commands on the server | Needs its own sign-in in production, which does not exist until Phase 003 |
| New ways in | None | One more endpoint to protect, approve and test |
| When the service is full | Works: it does not need a web worker | Needs a free worker, just when they are short |
| Watching over time | Run it again, or use `watch` | Updates by itself |
| Use from a phone or browser | No | Yes |
| Hosts without command access | Cannot be used | Works |
| Alerts | `--json` can feed a monitoring tool | Needs more work |
| Measured time to show the figures | 0.17 s | 0.18 s |

## Recommendation

**A, the command.** It adds nothing that can be attacked and still works in an overload, which is when it is needed most. The trial page was safe only because it listened on this computer alone. A production page has to wait for real sign-in.

Choose B if the production host will not allow commands.

## Decision

| Date | Owner's choice | Reason |
|---|---|---|
| 2026-12-23 | A, the command, for now | The owner accepted the recommendation from the comparison above, without trying both. The underlying code should work first. |

**Later:** operators should have a browser dashboard that shows health and can run commands. It needs real sign-in (Phase 003) and an operator role, and it has not been planned yet. It can use the same `HealthReport` class. Operator tools should be written in PHP where possible.
