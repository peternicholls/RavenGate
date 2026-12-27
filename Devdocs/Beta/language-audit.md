# RavenGateQ beta language audit

Reviewed the English source copy for the landing page, invitation and sign-in flow, workspace, help, support and file verification using [clarify](../../.agents/skills/clarify/SKILL.md). The owner accepted the 11 recommendations below. They are implemented locally. The original wording is retained here for comparison.

## Fix first

| Source and current wording | Where readers may hesitate | Suggested wording |
|---|---|---|
| [Home](../../frontend/src/routes/+page.svelte) “Private beta · Both people need an invitation.” | The sender might think the link they create also grants beta access. | Both of you need an invitation to the private beta before you can transfer files. |
| [Join](../../frontend/src/routes/join/+page.svelte) and [workspace](../../frontend/src/routes/app/+page.svelte) “Join a share” | The person who chose “Receive files” now has to learn what a share is. | Receive files |
| [Access](../../frontend/src/lib/site/TransferBenefits.svelte) “Privacy by design” and “The link only lets someone ask.” | Neither line says what the person can ask for or who decides. | Use “Who can receive your files?” as the heading. Open with “Anyone with the link and beta access can request the files. You decide whether to approve them.” Keep the closing and expiry rules. |
| [Help](../../frontend/src/routes/help/+page.svelte) “Compare them within 10 minutes in an email conversation at addresses you already trust.” | The deadline and the trusted address are easy to miss in one long instruction. | Email the other person at an address you already trust. Compare the eight characters on both screens within 10 minutes. Keep the warning that RavenGate never sends this email and distinguish the join code. |
| [Support](../../frontend/src/routes/support/+page.svelte) “the identity provider’s verification message” | Someone who cannot sign in needs to know what to look for. | If you registered by email, look in your inbox and spam folder for the email asking you to verify your address. |
| [File check](../../frontend/src/routes/verify/+page.svelte) “Matching fingerprints check file contents.” | It’s unclear what a match establishes. | If the fingerprints match, your copy has the same contents as the original. This doesn’t tell you whether the file is safe to open or how it reached you. |

## Cut repetition and jargon

| Source | Suggested change and reason |
|---|---|
| [Home](../../frontend/src/routes/+page.svelte) | Replace “Transfer files directly. Person to person. Just your browser.” with “Send large files straight to another person” and “Keep both browsers open until the transfer finishes.” This gives the recipient a practical requirement. Keep the separate statement about what RavenGate stores or relays. |
| [FAQ](../../frontend/src/lib/site/TransferBenefits.svelte) | Replace “DERP infrastructure” with “Tailscale may use a relay to carry encrypted traffic. Your browser can’t reliably tell you when this happens.” Keep the technical name in linked help. |
| [Footer prompt](../../frontend/src/lib/site/TransferBenefits.svelte) | Remove “Ready to send your files?” The adjacent “Start a transfer” already gives the action. Replace “Check the privacy promise” higher up with “See what RavenGate records”. |
| [Large transfers](../../frontend/src/routes/help/+page.svelte) | Replace “as the browser commits progress” with “Your browser may need extra time to save very large files.” Retain the space estimate and the separate drive check. |
| [Formats](../../frontend/src/lib/site/LargeFiles.svelte) | Replace the three sentences about ZIP files with “Send the ZIP without unpacking it. The recipient can unpack it after the file check.” |

## Keep

“Send files”, “Receive files” and “Request access” describe the action clearly. The worked transfer times help people decide whether to split a job. Keep the distinction between RavenGate and a possible Tailscale relay wherever routing matters.

## Verification

Updated the [landing tests](../../frontend/tests/landing.spec.ts) for the headline, beta access, approval and relay wording. All 193 frontend tests passed. Svelte reported no errors or warnings.

In local Chrome at 320, 390 and 1440 CSS pixels, the headline wrapped to two lines. Home, help, support, verification, network testing and the receiving workspace showed no horizontal overflow. Opening /join selected receive mode and routed to /app. These checks did not cover a signed-in transfer, physical phones or user research.
