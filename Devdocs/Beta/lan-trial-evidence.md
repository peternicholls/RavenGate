# Local network and discovery trials

**26 December 2026** · Two separate Linux browser containers used the same loopback beta service. The normal local bridge gave each device its own network namespace, address and routing table. The trials used synthetic email accounts 86 and 87, the sender’s approval, independent short-code comparison on both devices, recipient consent and an independent Node SHA-256 check on a downloaded 1 MiB + 37 B fixture.

| Local route | Chromium to Chromium | Firefox to Firefox |
|---|---|---|
| Normal local bridge, ordinary beta build | Verified file | Verified file |
| Normal local bridge, private STUN discovery | Verified file, one discovery response for each participant | Verified file, one discovery response for each participant |
| Receiver on a separate internal network without a default route | No transfer. Both participants saw network diagnostics, retry and help | No comparison code in the initial 55-second observation window. No file sent |

These are local containers on one computer. They do not establish WAN connectivity, traversal of a customer’s NAT or any particular Tailscale route. The Chromium cases additionally checked the application’s DTLS and direct connection display.

## What changed during testing

The first isolated receiver could reach the identity and signaling service through the test proxy but did not offer a working peer route. Both browsers reached approval. In the isolated Chromium trial the receiver sent zero separate candidate messages. Early observation ended after 55 seconds. A later Chromium trial waited for the application’s timeout and verified the failure actions on both screens without selecting a file.

An early STUN fixture saw zero responses. The test now navigates directly to the temporary static build after sign-in and checks its response marker. On the ordinary bridge the first Firefox discovery attempt reached the secondary interface from an unexpected source. The test fixture was then bound to the primary test LAN for the two synthetic participants. Both browser families subsequently received one STUN Binding response per device with zero rejected requests. The unmodified application also transferred successfully on that bridge with discovery disabled. The observations do not isolate a single cause for the earlier timeouts.

The optional [STUN Binding fixture](../../frontend/beta/lan-stun.cjs) implements a limited local [RFC 8489 Binding response](https://www.rfc-editor.org/rfc/rfc8489.html#section-7.3.1). It accepts requests only from the two test addresses and has no relay functionality. The fixture never enters the hosted package. Browser candidate selection is unchanged. The test forwards only local HTTPS setup traffic and keeps the browser-control connection private. It publishes no new host ports. The containers, temporary build and private test network are removed on exit.

## Reproduce from the source checkout

Start the local beta first. Run [the cross-browser script](../../scripts/beta-cross-browser.sh) with no arguments to download the pinned Playwright image and exercise a mixed pair. The [two-container runner](../../scripts/beta-lan-trial.py) reuses that image. The [browser trial](../../frontend/beta/lan-transfer.mjs) prints a fixed stage name if a step fails. Avoid concurrent sign-in suites on the same service.

```sh
BETA_LAN_BROWSER=chromium scripts/beta-cross-browser.sh --lan
BETA_LAN_BROWSER=firefox scripts/beta-cross-browser.sh --lan
BETA_LAN_BROWSER=chromium scripts/beta-cross-browser.sh --lan-stun
BETA_LAN_BROWSER=firefox scripts/beta-cross-browser.sh --lan-stun
BETA_LAN_BROWSER=chromium BETA_LAN_PROFILE=isolated scripts/beta-cross-browser.sh --lan
```

The dry runs `--lan-dry-run` and `--lan-stun-dry-run` exercise startup and the scoped local TLS setup without signing in. Only the test profiles use the local issuer CA or a verified local certificate key. No system trust setting is changed.
