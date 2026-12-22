# ADR 007 — Host profile and worker ceiling

Status: **Local profile recorded; production host selection remains deferred.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/evidence/H1.md` and setup record.

## Compared profiles

| Profile | Observed/known | Disposition |
|---|---|---|
| Local Mac Studio + Docker Desktop | Linux ARM64 VM, Docker 29.10.2, 24 CPUs, about 31 GiB. H1 fixture: PHP-FPM 8.6.1, Nginx 1.31.11, eight static children, 60s request cap. | Accepted for this-stage synthetic H1 and local development only. It is not a hosted deployment profile. |
| Local Homebrew PHP | PHP CLI/FPM 8.6.1 available; no local Nginx installed. | Useful for syntax and quick checks; not used for H1 worker measurements. |
| Shared PHP host | Provider, PHP extensions, pool size, proxy buffering/idle timeout, DB driver and migration rights are not supplied. | No production host qualified or selected. Carry forward to Phase 002 before deployment. |
| Hosted CI/daemon host | Owner-directed local CI; no hosted CI. Persistent daemons are outside the product plan. | Excluded. |

## Decision

For Sprint 1 feasibility, use local Docker as the authorized test profile. The tested synthetic profile can handle `C=6` concurrent streams with `W=8`, `R=2`, `S=3` under the agreed thresholds. Treat these as a local scenario, not a production ceiling. Do not set user-facing concurrent-share capacity from this result.

The test harness used a bounded, file-backed synthetic journal. Database driver and migration/rollback capability remain unverified; SQLite is only a disposable-test best guess from setup.md. The local long-poll profile used the same six of eight PHP workers as SSE because each held request waited up to eight seconds; event p95 was 0.105 s locally, but no production fallback cost can be inferred. Phase 002 must confirm the selected relational DB and migration/rollback capability, then repeat concurrency, replacement, replay and fallback cases against the application.

## Rejected / unproven profiles

No profile is rejected as a product host because no provider details were available. Any host requiring long-lived WebSocket daemons or byte relay conflicts with the current constraints. Unknown worker/proxy limits mean “not qualified”, not a pass.
