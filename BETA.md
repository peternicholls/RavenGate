# RavenGate private beta

Send large files directly to the person you approve. Both people stay online. An invitation lets the recipient request access. They cannot get the files just by holding a link. Check their verified address and compare the short code using your own trusted email conversation. The transfer is encrypted in transit and the receiving device checks every file against the original.

This is an installable testing build. Use synthetic files for the first trial. The package contains no tester accounts or credentials. Public hosting, live identity providers and real-user operation require separate checks.

## Try two accounts on this Mac

In the source checkout, double-click `scripts/Open RavenGate.command`. Keep its Terminal window open. Two temporary Chrome windows use the generated local sender and receiver. No passwords need to be copied. The command checks the local certificate against a private development authority and pins just that certificate key in the trial windows. It does not install a system certificate or change a normal browser profile. Save any wanted downloads before closing the trial. Closing the windows removes the temporary profiles and their recovery data.

In the sender window, open **How it works** and choose **Try a test file**. Save the 33.6 MB sample to a local folder, return to the workspace and send it to the other window. In the recipient window, save the verified file to a different folder. Under **Try a test file**, choose **Check the received copy** and select the saved file. Look for **The fingerprints match**. The public test file has SHA-256 `021bacccba2877dda53ce931fa5b9f7c268e7b5fedba425919961bf0281a01f1`.

For registration, run `"scripts/Open RavenGate.command" --signed-out`. The local test page identifies a fresh registration address and links to its inbox. If that address has already been used, sign in again or reset its password from the identity form. The issuer and mail viewer are for synthetic identities only.

## Run the local beta from the source checkout

1. Use Docker Compose, Node 26, npm, PHP 8.4.1 or newer, Composer, Python 3.11 or newer, OpenSSL and rsync.
2. Run `scripts/ci-local.sh` to verify the checkout and build the site. Run `scripts/beta-local.sh up`, then `scripts/beta-local.sh verify`.
3. Open [RavenGate](https://localhost:9443) in two independent browser profiles. The local certificate uses a private development authority. Follow the [runtime guide](Devdocs/runbooks/beta-runtime.md). The service binds to this computer.
4. Use the two generated test accounts in `.artifacts/beta-runtime/accounts.json`. For a fresh registration, use the registration address in that file and open the [test inbox](http://127.0.0.1:8025) in the same browser profile. Use only made-up information. The Apple and Google options on this machine exercise local simulations.
5. Stop the local stack with `scripts/beta-local.sh down` when finished. This preserves the isolated database. The destructive reset is unnecessary for ordinary use.

## Install the hosted package

The archive includes pre-built pages, Laravel with production dependencies, database migrations, hosting templates and managed identity configuration. No local issuer, mail viewer or signing keys are included.

1. Verify the supplied package digest against the value recorded by the build operator. Extract it outside the document root. The only public directory is `frontend/build`. Run `shasum -a 256 -c SHA256SUMS` from the extracted root.
2. Follow [managed sign-in](deploy/identity-managed/README.md) for a dedicated tenant, sender verification and the Apple and Google callback registrations. Use the same selected addresses at the provider and the service.
3. Follow [hosted installation](Devdocs/runbooks/beta-runtime.md) for PHP-FPM, a transactional database, TLS, secret generation, migrations, expiry and health. Protect the private environment file. Back up any existing database before applying migrations. Check your recovery path.
4. Validate registration, verification email delivery, sign-in via each real provider, negative access, the two-person trial below and host capacity. Check privacy, retention and deletion settings with the owner before admitting real users.

## First two-person trial

- **Sender** Select a disposable file, an empty file and a larger video. Create an invitation and pass the entire link privately to the other person.
- **Recipient** Open the link, check the sender’s address and request access. The first time through, ask the sender to decline. Verify you receive no files. Start a fresh invitation.
- **Together** Check the addresses. After approval, compare the short codes outside RavenGate. Each person confirms independently. In a negative trial choose **Codes differ**. A new attempt requires fresh approval.
- **Sender** Select **Send files**. The recipient checks the names and sizes, then accepts or declines. Choose **Accept to folder** for a large project. Keep both tabs open. A failed network connection must stop with advice and no file relay.
- **Recipient** Save verified downloads individually or as a single ZIP. If you chose a folder, look for the new RavenGate subfolder and make sure the incomplete warning is gone. For an independent comparison, run `shasum -a 256` on the source and each received file. Check that the sender and recipient both see completion and that the invitation no longer works.

## Interruptions

- Keep both tabs open during a brief network drop. Automatic recovery has up to three attempts within 30 seconds. Compare the fresh code before resuming.
- With a supported desktop destination, refresh once during a transfer. Sign in again if asked. Reselect the original files or reopen the destination when prompted. If the partial copy cannot be trusted, restart in a fresh folder. The previous folder is left alone.
- A waiting recipient can reopen the original link. Once the recipient is approved, use **Recent transfers**. Direct approval can expire after 10 minutes without a check-in and sooner during reconnection. A fresh approval requires a new transfer.
- A receiver can verify files even when the service is temporarily unreachable. If confirmation is pending, choose **Retry confirmation**. Check **Recent transfers** in the workspace for outstanding invitations. A closed share cannot retrieve files from the service.

Use the transfer log to report a problem. Review it first. Never send private files, invitations, short codes, account tokens, passwords or raw network captures as feedback.

## Scope and limits

- Direct transfer requires the two participants to be online and reachable. Some networks block it. Tailnet Mode is optional. Tailscale can relay encrypted traffic over DERP, and the browser cannot establish whether that happened.
- Start with current desktop Chrome or Edge. Firefox uses session-only recovery. Safari and mobile have additional restrictions. Check local free space and keep the receiving tab in front. A browser with no writable destination needs enough memory for the files.
- Verification checks integrity on the recipient's device. The service records the recipient's completion report. It never reads the file. Application-layer encryption and the reusable add-on are post-v1 work.
- Local checks do not establish production capacity, independent external security certification, or success across two separate customer networks.
