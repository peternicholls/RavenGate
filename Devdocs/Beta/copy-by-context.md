# Does the copy belong here?

Source review of 6363e59 against cd3dbd1. All 13 recommendations implemented. The table records the original review. The first pass treated useful instructions as helpful everywhere. This review asks what the reader is deciding at each point.

## Homepage

| Source | What interrupts the message | Recommended treatment |
|---|---|---|
| [Hero](../../frontend/src/routes/+page.svelte#L19) | “Keep both browsers open” replaced “Just your browser.” The first thing the visitor learns is a chore. | Restore “Just your browser. **RavenGate never stores or relays file contents.**” Keep the new headline. |
| [Below the buttons](../../frontend/src/routes/+page.svelte#L24) | The longer eligibility sentence repeats the purpose of the buttons. | “Private beta · Both people need a beta invitation.” Keep this visible before sign-in. |
| [Video rushes](../../frontend/src/lib/site/LargeFiles.svelte#L4) | “by choosing the whole folder” starts a tutorial. | “Send your editor the original footage with the camera card’s folder structure intact.” Keep folder selection in the guide. |
| [Projects](../../frontend/src/lib/site/LargeFiles.svelte#L6) | The example becomes a choice between browsers and ZIP preparation. | “Send a project and its linked media together.” Link directly to folder support and ZIP guidance from this example. |
| [ZIP files](../../frontend/src/lib/site/LargeFiles.svelte#L7) | The second sentence tells the recipient when to unpack a file. | “Send an existing ZIP as it is.” Keep verification instructions at receipt. |
| [Disc images](../../frontend/src/lib/site/LargeFiles.svelte#L8) | The voice switches from sender to recipient halfway through. | “Send an ISO or DMG as a single file.” Retain the space, source and mounting warnings in receiving guidance before shortening this example. |
| [Recipient approval](../../frontend/src/lib/site/TransferBenefits.svelte#L59) | “Close an invitation” is a command where the reader wants to understand control. | “You choose who gets the files. You can close the link at any time to stop new requests.” Retain the expiry terms and explain that closing cannot recall a copy. |
| [Recipient approval](../../frontend/src/lib/site/TransferBenefits.svelte#L63) | The same answer shifts to routing, failure and Tailscale. | Group those qualifications with “Where do your files go?” Keep the relay exception visible beside the routing claim. |
| [Online FAQ](../../frontend/src/lib/site/TransferBenefits.svelte#L73) | “You don’t need to install an app” interrupts the answer about availability. | Keep the installation benefit in the hero. Here use “Yes. There’s no stored copy to collect later, so keep both tabs open until the transfer finishes.” |
| [Recipient FAQ](../../frontend/src/lib/site/TransferBenefits.svelte#L76) | Repeats the preceding section with a near-identical question. | Make the distinct consequence the question. “Can I take back a file I’ve sent?” Explain who controls a received copy. Preserve the one-recipient limit above. |

## Inside the product

| Source | What interrupts the task | Recommended treatment |
|---|---|---|
| [Sign-in](../../frontend/src/routes/login/+page.svelte#L83) | The reader gets code comparison instructions before seeing a request or a code. | Keep the invited email and identity check here. Give comparison instructions at approval and reconnection. Retain trial-specific warnings. |
| [Send workspace](../../frontend/src/routes/app/+page.svelte#L327) | A privacy assurance runs into an unrelated network warning. | Put “Both of you need to stay online. Keep this tab open until the transfer finishes.” near the start action. Keep the network warning beside the connection check and file handling details by the file picker. |
| [Connection test](../../frontend/src/routes/test-network/+page.svelte#L82) | The positive result mixes next steps with STUN terminology. | “Try connecting to the other person. Whether it works depends on both networks.” Keep the STUN result under Technical details and the disclosure before the test. |

## Leave in place

The audio example describes a real use. The illustrated transfer is a worked example. The FAQ, interrupted-transfer support, file review and recovery screens are appropriate places for instructions. Preserve the privacy page’s actionable checks and the technical guide’s verification steps. Before moving any warning, verify that people can see it at the relevant decision on both sender and recipient paths.

## Verification

193 unit tests passed. Local Chrome checks covered eight public pages at five widths from 320 to 1440 pixels, the network test, invitation and code comparison, and a synthetic ISO warning before acceptance. These checks used desktop Chrome with resized viewports.
