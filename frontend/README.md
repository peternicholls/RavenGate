# RavenGate frontend

SvelteKit 3 and strict TypeScript. The public site and transfer workspace build to `frontend/build`. Identity and signaling use same-origin Laravel routes. No browser script depends on a third-party CDN.

## Layout

| Path | Holds |
|---|---|
| `src/routes/` | Website, help, privacy, network checks, login, invitation and transfer workspace |
| `src/lib/connect/` | Verified share grants, DTLS fingerprints and peer connection |
| `src/lib/transfer/` | Frames, ACKs, worker hashing, recovery metadata and local output |
| `src/lib/workspace/` | User controls, progress, connection details and recent transfers |
| `beta/` | Real OIDC and transfer tests with isolated local profiles |
| `src/lib/signaling/` | [`SignalingClient`](src/lib/signaling/client.ts) and its parts |
| `src/routes/dev/signaling/` | Test page, left out of normal builds |
| `tests/signaling/` | Client tests (Vitest) |
| `e2e/` | Browser tests (Playwright, Chrome and Firefox) |

## Work on it

```bash
npm ci
npm run check
npm test
npm run build
```

The [private beta](../BETA.md) uses the full website at port 9443. Run `BETA_REVOCATION=1 npm run test:beta -- --project=chrome` against the isolated local stack. This includes the one-minute revocation exercise. Avoid concurrent identity suites on the same origin. The service enforces sign-in and invitation limits during testing.

- `BETA_LARGE_MIB=4097 npm run test:beta -- large.spec.ts --project=chrome` runs the separate scale trial. The test replaces the folder picker with the browser's disposable origin filesystem and independently rehashes the saved file. It checks free space before creating temporary data.
- From the repository root, run `scripts/beta-cross-browser.sh` for the Linux Chromium and Firefox pair, or `scripts/beta-cross-browser.sh --native-folder` for the Chromium directory chooser and refresh test inside the disposable Linux container.
- To rehearse delivery through the hosted Nginx template with synthetic sign-in, use the [hosted rehearsal](../Devdocs/runbooks/beta-runtime.md#independent-hosted-rehearsal-from-the-source-checkout).

The older signaling browser tests need the separate acceptance service. From the repository root run `scripts/acceptance-local.sh up`, then `test all`, then `down`. Install Firefox for Playwright with `npx playwright install firefox`.

See the [integration guide](../Devdocs/Phase002/integration.md) for using the client.
