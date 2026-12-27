# Browser connection checks

The local beta runtime ran with synthetic accounts and a local identity provider. No public service or real user account was used.

| Check | Result |
|---|---|
| Chrome on macOS, `npx playwright test --config beta.config.ts beta/connection.spec.ts --project=chrome` from `frontend/` | 4 passed in 13.2 seconds. Covered login, verified recipient, approval, bilateral SAS, gate denial before confirmation, mismatch and fresh approval, rejection, and refresh with fresh SAS. The gate test calls the receiver's manifest acceptance method with synthetic test state. |
| `scripts/beta-cross-browser.sh` from the repository root | Both Chromium to Firefox and Firefox to Chromium established DTLS, matched SAS and exposed the channel only after bilateral confirmation. Both directions also transferred an empty file and an 8 MiB file and compared the downloaded SHA-256 against an independent Node digest. The full mixed suite passed 6 tests in 43.0 seconds, including live interruption and recovery in both directions. |
| `npm test` from `frontend/`, focused `tests/connect` and `tests/signaling/direct.spec.ts` | 59 passed in the focused run. Covers code derivation, consent, refusal, session denial and offline check-ins. |

The cross-browser script uses synthetic Keycloak seats 80 and 81 by default. Set an even `BETA_SEAT_OFFSET` from 80 to 88 to select another reserved pair. It provisions missing local seats and changes only the temporary account copy. The cross-browser script uses the pinned Playwright Linux image, a disposable container and a read-only temporary source snapshot. It mounts a temporary copy of the local synthetic accounts and removes the copy on exit. The image is 3.34 GiB unpacked. It requires the beta runtime to be running. Pass a Playwright test file or filter to run additional cases.

The macOS headless Firefox run gathered host candidates and failed ICE even in an independent native WebRTC test. The Linux browser pair passed in both directions. Physical devices and restrictive networks still need testing. The mixed-browser transfer check covers 8 MiB of synthetic data on the same Linux container network. See the [authenticated scale results](../../004-direct-transfer/evidence.md) and the [integrated beta record](../../../Devdocs/Beta/README.md) for the additional desktop trials.

The controller revokes a direct channel after an explicit authorization denial, owner closure, rejection or replacement. A peer timeout or temporary service outage alone permits an already verified channel to continue. An attested completion retains the channel while final frames drain.

The local reconnect deadline is 30 seconds from detected connection loss, with at most three new attempts. A newly established DTLS channel ends the network deadline and leaves time for human comparison.

The optional live owner-closure test passed in 1.1 minutes on Chrome. It kept the sender data channel open after closing the share through the service and observed receiver revocation at the next check-in. Run `BETA_REVOCATION=1 npx playwright test --config beta.config.ts beta/connection.spec.ts --project=chrome -g "explicit owner closure"` from `frontend/`.

The live recovery checks interrupted a partially transferred 8 MiB file, compared a fresh SAS for the same approved request and verified the resumed download against an independent SHA-256 digest. Privacy statistics returned only DTLS state, path category and byte counts.
