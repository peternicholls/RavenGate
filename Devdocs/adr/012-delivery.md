# ADR 012 — Local development and package recovery profile

Status: **Proposed for Sprint 1 local work; clean package recovery rehearsal remains pending.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/setup.md`, local H1 fixture and `quickstart.md`.

## Environment comparison

| Option | Fit | Decision |
|---|---|---|
| Mac Studio native tools | Node 26.15.1, npm, PHP 8.6.1 and Composer available; quick syntax and frontend work. | Primary owner workstation. Keep tools pinned in lockfiles when shells are created. |
| Docker Desktop local VM | Linux ARM64, 24 CPUs, ~31 GiB; H1 PHP-FPM/Nginx images run reproducibly. | Use for Linux/FPM hosting simulations and disposable tests. Keep compose/config and fixture inputs in version control; state in tmpfs. |
| Hosted CI | Not part of owner direction. | No hosted runner/workflow. Local locked checks only. |
| Shared PHP deployment host | Not selected or profiled. | Do not package/deploy until Phase 002 host/migration checks and release gates pass. |

## Package recovery proposal

Build locally from locked dependencies, capture artifact path/digest and application health result, preserve the prior known-good package, then promote a verified artifact and restore the prior package if either health probe fails. Corrupt artifacts must be rejected before promotion. T033/T034 must implement and exercise this in a disposable directory; no live deployment is authorized.

## Open validation

Runtime/version pins for new frontend/backend shells, database driver and extensions remain open. Docker H1 does not validate Laravel, migrations, package repeatability or deployment rollback. Complete the clean replay and positive/negative packaging rehearsal before the Phase 001 gate.
