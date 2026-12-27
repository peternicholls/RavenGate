# RavenGate private beta

For the later Docker deployment on the shared HTTPS hostname, see the [device trial](../runbooks/device-trial.md). Use its access card for both local and remote participants. The archive and source hashes below describe the earlier standalone build, before the device path and completed-connection changes.

**26 December 2026 · Local testing build** on branch `003-beta-launch`, based on `5366f15cff252d272a456489e9297e9cd726eaa7`. The base commit predates the changes in this working tree. The package digest identifies the built candidate.

[Two-person trial](../../BETA.md) · [Host installation](../runbooks/beta-runtime.md) · [Managed identity setup](../../deploy/identity-managed/README.md) · [Package verification](packaging.md) · [Browser results](browser-matrix.md)

## Installable candidate

The local distribution is `.artifacts/hosted-beta/RavenGate-hosted-beta.tar.gz` with a matching `.sha256` file. It is 5,979,217 bytes. Its SHA-256 is

```text
1e2e0a425753f9a56746860ac74738d01f6c6b27ea874c4f630feb9c1fa4ec7a
```

Use the digest from a trusted copy of this record. A checksum distributed with an archive alone cannot establish publisher identity. The build contains production dependencies, pre-rendered pages, the PHP application, database migrations, host templates, operator scripts, managed sign-in configuration and a file manifest. No test credentials or local identity service are shipped.

The [archive browser rehearsal](../../scripts/test-host-web.py) served the verified extraction using a fresh database, synthetic issuer and private mailbox. All five browser cases passed. It compared **6,908** running website, backend and protocol files against the package manifest. The [offline site validation](../../scripts/verify-beta-site.py) checked 11 HTML files, 377 local references including the three local font assets, seven external text links and 11 inline script hashes. External text destinations are not loaded by this check.

The [source inventory](evidence/source-inputs.sha256) covers 234 files, including the frontend sources and the application, operator and provider files used by the archive. Run `shasum -a 256 -c Devdocs/Beta/evidence/source-inputs.sha256` against the matching pre-trial source snapshot. The archive's own `SHA256SUMS` includes the built assets and installed production libraries.

## Try it on this Mac

1. Start Docker Desktop and double-click [Open RavenGate.command](../../scripts/Open%20RavenGate.command). The two temporary Chrome profiles open the local sender and recipient. Keep the Terminal window open. The launcher checks the private certificate. An ordinary browser may warn about the local authority.
2. Open **How it works** and choose **Try a test file**. Create a 33.6 MB sample, then select it in the sender window. Copy the invitation into the other window. Request access, check the address and approve. Each person compares the code separately and confirms it. The sender chooses **Send files** and the recipient accepts.
3. Save the received copy. Under **Try a test file** choose **Check the received copy**. Compare the result with the [independently calculated fingerprint](../../BETA.md#try-two-accounts-on-this-mac). Use the [restart guide](https://localhost:9443/help#restart) for the next trial.
4. Run `"scripts/Open RavenGate.command" --signed-out` for registration. Use the reserved example address shown on the local sign-in page and its [test inbox](http://127.0.0.1:8025). Only synthetic identities and test files belong in this local stack.

[Desktop website](evidence/website.png) · [Mobile layout](evidence/website-mobile.png) · [Tailnet help](evidence/tailnet.png) · [Desktop popover](evidence/tailnet-desktop.png)

The main beta binds to loopback on `https://localhost:9443`. A second computer cannot open it using that address. The hosted package is separate from this machine’s local accounts, issuer, mail viewer and keys.

## What the tests establish

The [desktop checks](browser-matrix.md) passed all 47 regular Chrome cases with the revocation exercise enabled. Scale, native chooser and mixed-engine trials ran separately. The final run honoured a 14-second sign-in limit before one retry. The working build also passed 192 frontend tests, 253 PHP tests with SQLite and five archive unit tests. The [MariaDB acceptance run](service-checks.md) includes overlapping PHP tests and concurrency coverage. The counts should not be added together.

| Area | Observed result |
|---|---|
| Sign-in | [Registration](../../frontend/beta/identity.spec.ts) exercised the actual local verification email and callback. Pending and uninvited identities had no share access. Apple and Google used isolated OIDC broker simulations. The [Auth0 template](../../deploy/identity-managed/) passed local Terraform formatting and validation. Both action tests passed. No live tenant was created. |
| Approval and consent | [Browser checks](../../specs/003-beta-launch/evidence/browser.md) covered a rejected recipient, mismatched codes, fresh approval and a new comparison. A recipient cannot accept a file list until both sides confirm. [Logout and recovery tests](../../frontend/beta/workspace.spec.ts) cover multiple tabs and a sign-out request interrupted by service loss. |
| Tailnet Mode | The [information button](../../frontend/src/lib/workspace/TailnetHelp.svelte) opens independently of the checkbox and links to the [guide](https://localhost:9443/help#tailnet). [Browser tests](../../frontend/beta/tailnet.spec.ts) cover 320, 390 and 1,440 pixel widths, keyboard focus, Escape, outside click and the new-tab link. Both people must accept the relay disclosure. No live Tailscale route was tested. |
| Large files | Two signed-in Chrome profiles transferred [2,049 MiB + 37 B](evidence/transfer-2g.json) and [4,097 MiB + 37 B](evidence/transfer-4g.json). A [second 4 GiB run](evidence/transfer-4g-progress.json) checked the sender waiting state and the recipient’s progress. The [final candidate](evidence/transfer-3g-candidate.json) repeated those checks with 3,073 MiB + 37 B in 233.050 seconds. Saved files matched a streamed Node/OpenSSL SHA-256. The tests used a disposable browser filesystem on one Mac. |
| Network observations | During both 4 GiB tests the browser reported DTLS and host candidates. The largest observed HTTP request body after setup was 177 bytes. The observers found no filename or whole-file fingerprint in request bodies or URLs. [Method](../../frontend/beta/large.spec.ts). This is evidence for these trials. A browser cannot see every underlying network hop. |
| Responsiveness | The [100 GiB + 37 B check](evidence/hash-100g.json) covered **hashing only**. The worker processed 25,601 slices in 487.693 seconds. The 95th percentile of 24,384 UI timing probes was 1 ms. [Procedure](../../experiments/feasibility/streaming-hash/beta-scale.mjs). |
| Projects and recovery | [Project ZIP](../../frontend/beta/project.spec.ts), [low storage and tab refresh](../../frontend/beta/recovery.spec.ts), [folder safety](../../frontend/beta/storage.spec.ts) and [native Linux Chromium access](native-folder-evidence.md) cover different paths. A prior private-mode test ran out of space near 2,000 MiB. The larger runs used a temporary disk-backed profile. |
| Network failure | The [blocked-route test](../../frontend/beta/network.spec.ts) withheld usable candidates while leaving authentication and signaling intact. Both people saw help, a network test and retry. After restoring routes, both could reconnect and compare the new code. Chromium and Firefox also [transferred and recovered](../../frontend/beta/connection.spec.ts) in both directions on Linux. |
| Hosted rehearsal | The [second isolated stack](../runbooks/beta-runtime.md#independent-hosted-rehearsal-from-the-source-checkout) served the hosted Nginx template on port 9543. Configuration, discovery, schema, migrations, headers and five browser tests passed, including two simulated social identities and transfer of the generated sample. The [installer test](../../scripts/test-host-install.py) exercised a disposable MariaDB, invalid configuration, repeated installation, stale events, schema drift and a missing capacity row. [Archive rehearsal](../../scripts/rehearse-beta-package.py) rejected damaged or unsafe inputs and restored the prior application after a failed health check. |
| Project size | The [1,000-file check](evidence/project-1000.json) used a nested project of small synthetic assets. Every ZIP path and SHA-256 matched. No file information was detected in the observed HTTP requests. This checks the file-count limit. The multi-gigabyte tests measure large single files. |
| Local network | [Two-container trials](lan-trial-evidence.md) transferred independently checked data between two Linux Chromium instances and separately between two Linux Firefox instances. Both worked with and without a private STUN fixture on the ordinary bridge. When the receiver lacked a default route, the Chromium test confirmed both people saw recovery guidance before file selection. |
| Service capacity | [Sustained tests](service-checks.md) delivered all 2,160 setup messages across 15 minutes each of streaming and polling. Three overload trials held the six-request ceiling. Twenty simulated direct clients held zero setup slots and made 148 successful check-ins. Service and database recovery after a five-minute outage preserved both participants’ places. The [interruption trial](evidence/signaling-soak.json) applied 181 messages in each direction with no loss, duplicates or reordering. |
| Configuration | [Three offline plans](../../deploy/identity-managed/tests/README.md) exercised the Auth0 resources with a mock provider, including rejection of an insecure origin and an empty tester list. [Two action checks](../../deploy/identity-managed/test-actions.cjs) tested the invitation rules. |

## How to interpret the privacy promise

RavenGate does not provide a file upload or relay endpoint. Both devices connect through WebRTC with DTLS. The site and identity provider process account and connection information. Optional Tailscale networking can carry encrypted traffic over a third-party DERP relay. Other network software or a cloud-synchronised destination can affect the path or saved copy. The receiver reports successful verification. The service cannot inspect the files. [Privacy guide](https://localhost:9443/privacy) · [Technical checks](https://localhost:9443/technical#inspect) · [Data lifecycle](../adr/011-privacy.md)

## Remaining checks before external testing

- The operator needs an HTTPS host, a dedicated managed OIDC tenant, verified email delivery, Apple and Google credentials and the same selected-address list on the host and tenant. The templates use Auth0. Test each real callback, including private relay addresses.
- Qualify the intended network paths, browsers and filesystems on separate physical devices. macOS headless Firefox and WebKit did not establish host-only ICE in the local pairing trials. A Playwright WebKit run does not certify Safari. Mobile suspension, actual power loss, drive exhaustion and remote networks remain open.
- Confirm host worker capacity, backup expiry, the issuer’s account lifecycle, log redaction, incident contact and scheduled deletion. The previous [Phase 002 record](../Phase002/reviews.md) leaves the owner’s T090 capacity exercise open. Existing local decisions do not confer production approval.
- Review the [195 requirements](coverage.md), [64 checklist items](checklist-review.md) and the [sprint gate](../SPRINT-PLAN.md#v10-release-gate-between-sprint-9-and-sprint-10). The [identity](identity-review.md), [recovery](recovery-review.md) and [release](release-review.md) rechecks are independent agent source reviews with dated hashes. They provide no external certification. Application-layer encryption and the reusable SvelteKit add-on remain [later-phase work](../SprintPhases/README.md).
