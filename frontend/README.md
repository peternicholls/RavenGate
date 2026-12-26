# RavenGate frontend

SvelteKit and TypeScript. So far it holds the signaling client and a test page. There is no user interface for transfers yet.

## Layout

| Path | Holds |
|---|---|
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

Browser tests need the local service. From the repository root run `scripts/acceptance-local.sh up`, then `test all`, then `down`. Install Firefox for Playwright with `npx playwright install firefox`.

See the [integration guide](../Devdocs/Phase002/integration.md) for using the client.
