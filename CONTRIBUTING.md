# Contributing

How changes get into RavenGate. The project has one owner, who reviews and accepts the work. The [constitution](.specify/memory/constitution.md) overrides anything here.

## Version control

Git, hosted on GitHub. `main` holds reviewed work.

| Topic | Practice |
|---|---|
| Branches | Branch from an up-to-date `main`. Feature work uses the specification number and a short name, such as `002-signaling-control-plane`. Smaller changes use `docs/…`, `fix/…` or `chore/…` (proposed). |
| Commits | One logical change each, with a `feat:`, `fix:`, `docs:` or `chore:` prefix and an imperative summary |
| Merging | Through a pull request, with a merge commit |
| Direct commits to `main` | None. GitHub requires a pull request, for the owner too, and blocks force pushes. |
| History | Do not rewrite anything that has been pushed to `main` |
| Secrets and data | Never commit `.env` files, keys, or real user data. The repository is public. |

After a pull request is merged, update your copy:

```bash
git switch main
git pull --ff-only
```

## Making a change

1. **Plan.** Features follow Spec Kit: specification, plan and tasks under `specs/NNN-name/`. Phases are done in order.
2. **Build**, with tests.
3. **Check** (below).
4. **Record.** Add a line under *Unreleased* in [CHANGELOG.md](CHANGELOG.md) if a user, operator or later developer would notice the change. Update the documents that the change makes untrue.
5. **Open a pull request.** Say what changed, what you ran and what is still open.
6. **Review and merge.** The owner decides. Changes to cryptography, sign-in or rate limits need an explicit security review.

## Checks

There is no hosted CI ([ADR 012](Devdocs/adr/012-delivery.md)), so a pull request shows no automatic results. Run these and report them.

| When | Command |
|---|---|
| Every code change | `scripts/ci-local.sh` (with the acceptance environment stopped) |
| Signaling service or client | `scripts/acceptance-local.sh up`, then `test all` and `test operations` (log privacy and restarts, not part of `all`), then `down` |
| Changes to capacity or timing | `load` and `soak`, as in the [quickstart](specs/002-signaling-control-plane/quickstart.md) |

Browser tests need Chrome, and Firefox installed with `npx playwright install firefox` in `frontend/`. Repeat that after Playwright is updated.

## Documents

- **Current documents** describe the project now. Keep them true.
- **Records** (evidence, reviews, decisions) describe what happened on a date. Add to them; do not rewrite them.
- `Devdocs/PRD.md`, `REQUIREMENTS.md`, `SPRINT-PLAN.md` and the constitution are pinned by `scripts/verify-sprint01.py`. If you change one, add its new SHA-256 under a dated heading in [baseline.md](Devdocs/Sprint01/baseline.md). Constitution changes also need the owner's approval.
- Keep links free of tracking parameters.

The [documentation index](Devdocs/README.md) shows which is which.
