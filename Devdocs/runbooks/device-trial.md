# RavenGate device trial

This is a separate Docker deployment for trying a transfer across a Mac, computer or phone. The ordinary local beta remains on port 9443 and still uses its own test issuer and inbox.

## Try it now

1. On the hosting Mac, double-click [Open RavenGate Access.command](../../scripts/Open%20RavenGate%20Access.command). The private card displays the live link, a phone QR code and separate test accounts. The QR contains only the public website address. Keep the card and passwords private.
2. Open that same HTTPS link on both devices. Choose **Sign in**, then **Continue with email**. Use **Studio** on one device and **Phone** on the other, or use the laptop and tablet accounts. Each has a different password. These are pre-authorised synthetic identities. The trial does not run public registration or upstream Apple or Google sign-in.
3. On the sender, open **How it works** and **Try a test file**. Create the sample, select it in the workspace and create an invitation. Open the full link on the recipient or paste it under **Receive files**.
4. Approve the expected address, compare the codes independently and confirm them on both screens. Select **Send files**, accept the files and save the checked copy. Leave both devices awake and keep the page in front on a phone.
5. Keep the Mac awake with Docker and Tailscale running. Visitors can open the site without Tailscale. **Use Tailnet Mode** is a separate optional transfer setting. Leave it off for an ordinary test.

Funnel exposes the website to the internet. The Mac's existing public HTTPS listener forwards only `/ravengate` to the Docker port `127.0.0.1:19443`. The other listeners on 8443 and 10000 remain private. Port 19443 is the local proxy target. The shared HTTPS address in the card is the correct browser address, including when testing here. [Funnel command and port options](https://tailscale.com/kb/1311/tailscale-funnel).

## Operate it

Run from the source checkout. The ordinary start command reuses the generated trial state. Opening the private card never starts a public service.

```sh
scripts/beta-funnel.py status
scripts/beta-funnel.py verify
```

Turn off just this website's public path, keeping the containers and database available.

```sh
scripts/beta-funnel.py off
```

Publish the site again after verifying the same local target.

```sh
scripts/beta-funnel.py publish
```

To stop the route and five containers, use `scripts/beta-funnel.py down`. To start them again, use `scripts/beta-funnel.py up`. The local database volume and generated identities persist. Do not use a global Tailscale reset. The route manager refuses to replace an unrelated handler, to change another device's configuration or to make a private listener public.

For a fresh setup, `scripts/beta-funnel.py start --port 19443` prepares and starts the local proxy only. Run `scripts/beta-funnel.py publish` to add the public route. A different unused high local port can be selected at initial setup. This profile targets a Mac already running a public Tailscale Funnel on 443. It requires the Docker, PHP project and frontend tooling used in the [local beta](beta-runtime.md), the Tailscale CLI, Python 3, OpenSSL and rsync. Swift on macOS creates and locally decodes the QR code. No trust certificate is installed on user devices.

## Boundaries

- Only the web proxy publishes a loopback port. The database, private OIDC back channel, generated access card, token service, administrator URLs and local mailbox stay outside the public route. A dedicated Keycloak realm has no public registration, password reset or social broker. Four interactive accounts and two separate verification accounts are generated. Sign-in uses the same OIDC, session and transfer approval checks as the application.
- The host-only state under `.artifacts/device-trial` contains credentials. Do not publish it or copy it into the website. Treat the other web applications on this hostname as trusted. Cookie and URL paths reduce accidental overlap but do not create separate browser security origins. Use test files only. A public rollout needs its own hostname, managed provider, retention review and real-device tests.
- The site and setup messages pass through Funnel. File transfers require a separate encrypted WebRTC path. The hosted browser build uses the normal STUN discovery configuration. Either network may block direct transfers. The privacy and technology pages describe the optional Tailscale relay risk. Check **Test network** on each device if the two clients cannot connect.
- The standard hosted installation and the original standalone build stay separate from this device trial. This subpath build also accounts for a peer leaving after verified completion. It stops recovery for a share that has already ended.

## Verification

On 26 December 2026 the public HTTPS home page matched the generated static build through all three observed public DNS answers. The [device check](../../scripts/beta-device-check.mjs) used two different Chrome processes on the same Mac, one with a phone-size viewport and a confirmed public Funnel address. It exercised the Tailnet help control, independent sign-in, the invitation link, approval, both short-code decisions, a 2,097,189-byte transfer, download, independent SHA-256 comparison and sign-out. The largest observed HTTP request body after approval was 177 bytes. The trial did not test physical phones, cellular data or two separate internet connections.

Run `node scripts/beta-device-check.mjs` against the running deployment. The optional argument is a current public IPv4 address for this Mac's Funnel hostname. It checks that the receiver reached that public address with normal TLS verification. The check uses only the generated verification accounts and suppresses private links, callbacks and passwords in its report.
