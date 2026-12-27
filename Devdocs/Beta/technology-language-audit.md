# Technology page language audit

Review of [How the files travel](../../frontend/src/routes/technical/+page.svelte) at 44ecf75. The review below records the proposal. The implemented page uses one ordered list for its seven headings and navigation links. Chrome checks covered all seven destinations at 390 and 1440 pixels and all five expanded panels at 320 pixels.

The reader has heard “No cloud” and wants to know how that works. Distinguish what the service does, what the browsers do and what the two people decide. The original gets this right in “Large files move in small pieces”. Use that level of specificity throughout.

## Editorial findings

| Passage | Problem | Recommendation |
|---|---|---|
| “RavenGate introduces the two devices” | The metaphor leaves “separate” unexplained. | Name the two routes for setup messages and files. |
| “The invitation starts a conversation” | It sounds like a messaging feature. | Explain what the link allows and who approves access. |
| “An invitation identifies a share” | Defines one internal term with another. | Describe the request the sender sees. |
| WebRTC, STUN, TURN and DERP | Readers meet four names before they can answer whether a relay is involved. | Explain the route first. Keep the Tailscale qualification next to it. |
| “Why compare a short code?” | The heading promises a reason. The first paragraph gives an algorithm. | Explain what a match checks, then offer the calculation. |
| “The default file chunk is 1 MiB” | The number means little until readers understand why files are divided. | Explain how the devices track missing pieces. Keep the default and message sizes distinct. |
| “Recovery uses checked local progress” | The nouns hide who checks what. | State when resuming works and which parts must travel again. |
| “Check a transfer yourself” | The browser tools need opening before the transfer. The instructions say so halfway through. | Give a simple check first and a separate advanced procedure in chronological order. |
| “What we measured in the beta” | The most useful evidence is buried under command-line instructions. | Put the result before those instructions. Keep the one-Mac limitation beside the figures. |

## Proposed page

**TECHNOLOGY**

# How the files travel

RavenGate handles sign-in and helps your browsers connect. The browsers send the files to each other over an encrypted connection. RavenGate’s servers never receive or store the files.

## Who can receive the files?

Both people sign in with an email address invited to the beta. The link lets the recipient request access. The sender sees the verified email address and decides whether to approve the request.

Only then does RavenGate pass the network details between the browsers so they can connect.

## How the browsers connect

The browsers use WebRTC to find a route between the two devices. A separate service can help a browser find its public network address. That service never handles the files.

If the browsers can’t connect, the transfer stops. RavenGate doesn’t offer a relay to carry the files. If you use Tailnet Mode, Tailscale may relay the encrypted traffic. Your browser can’t reliably tell you whether it did.

Both devices check in with RavenGate about once a minute. Because the files travel separately, a brief interruption to those check-ins needn’t interrupt the transfer. Signing out ends access.

## Why compare a short code?

The code helps you check that the encrypted connection reaches the person you expect. Each browser works out an eight-character code from the same pair of connection details.

Compare the codes by email using an address you already trust. RavenGate receives each person’s decision, but never sends the code for you. If the codes differ or you’re unsure, stop. If you reconnect, compare the new codes.

## Large files move in small pieces

Once both people confirm that the codes match, the recipient can see the file names and sizes. The sender’s browser also sends a digital fingerprint for each file. The files themselves only start moving when the recipient accepts.

The receiving browser keeps track of which pieces arrive so the sender can resend any that are missing. Once the whole file arrives, the receiving browser calculates its fingerprint and compares it with the original. A match tells you the contents are the same. It can’t tell you whether the file is safe to open.

The connection protects the files in transit. RavenGate doesn’t add encryption to the copy you save.

## What happens if the connection drops?

If your browser supports saving to a folder, it can keep a partial copy there. It records each piece only after saving it. When you resume, the browser checks the saved pieces against its records. Anything missing or changed has to be sent again.

[How to restart or resume a transfer](/help#restart)

## What we measured in the beta

In two tests on one Mac, we sent a disc image of just over 4 GiB between two Chrome profiles. In both tests the browser reported a direct, encrypted connection. After setup, the largest HTTP request body we saw was 177 bytes. The saved copies matched the originals in an independent fingerprint check.

We used a temporary browser folder. These tests show what happened on that Mac. They don’t measure internet speeds or establish how every network routes a transfer.

## Check a transfer yourself

Try a test file. During the transfer, open **Connection details** to see whether the connection is encrypted and which route your browser reports. Afterwards, use the **file checker** to compare the saved copy with the original.

These checks apply to this transfer. They can’t certify the website or either device.

---

## Technical detail to retain on the page

Use clearly labelled expandable sections next to the relevant explanation. Keep safety warnings and relay limits in the main text.

- **Sign-in and setup.** Keep the OpenID Connect link, verified identity checks, HTTPS setup messages and both ways of receiving updates.
- **Network routes.** Explain STUN address discovery, the absence of a RavenGate TURN relay and the possible Tailscale DERP relay. Keep the link to Tailnet help.
- **How the code is calculated.** Keep certificate fingerprints, sender-first ordering, SHA-256 and the first 40 bits displayed as eight characters. Distinguish this connection check from checking a file.
- **How the browsers send data.** Retain the 1 MiB default, smaller messages, ordered reliable WebRTC data channel, DTLS, limits on outstanding data and whole-file SHA-256.
- **Inspect the connection.** Before starting, open Network and the browser’s WebRTC diagnostics. Keep the original Chrome and Firefox addresses, filtering guidance and warning about credentials. Then explain what to observe while sending and how to compare hashes afterwards. Retain both platform commands, source revision caveat, operator verification and standards links.

Match navigation to the reading order. Preserve existing anchors and links when implementing. The measurements come from the [beta evidence summary](README.md#L43). This editorial review did not repeat those trials.
