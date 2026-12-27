# RavenGateQ beta UI audit and development backlog

Reviewed 27 December 2026 on `003-beta-launch`, using the working tree based on `5366f15cff252d272a456489e9297e9cd726eaa7`. Browser observations are from the installed loopback beta at `https://localhost:9443`. The running site served the same entry bundle names as the existing local build. Source references cover the working tree, which includes changes beyond the base commit. The requested `@simplify-ui` skill was unavailable. The audit used the installed audit, frontend-design and distill skills. The findings below describe the pre-change interface.

**Priority.** P1 covers decisions that can lead to the wrong recipient, lost access to an unsaved copy, or a blocked core flow. P2 covers avoidable friction and misleading guidance. P3 covers secondary tools and entry points. A task passes when every condition in its Pass line is met.

## Local implementation check · 27 December 2026

UI-101 through UI-114 have changes in the working tree. The rebuilt loopback beta passed Svelte checks, 193 frontend unit tests and 17 Chrome cases covering accessibility, battery controls, recovery, the public site, Tailnet help, transfer, verification and workspace actions. The [batch test](../../frontend/beta/transfer.spec.ts) also passed separately with the new discard prompt and return-to-downloads check. Offline validation checked 11 HTML files and 374 local references.

At 320 × 800 the invitation button ended around pixel 500. The measured main navigation and visible setup buttons met the 44 px target at 320, 390 and 1280 px. Chrome confirmed the paste error description, focus after clearing a file, and a local HTTP 404 with the new heading.

Full acceptance remains open for physical devices, assistive technology, simultaneous approval requests, all keyboard transitions, text zoom, managed sign-in and hosted or device proxy fallbacks. The local checks used synthetic identities. The supplied simplify-ui skill was installed after the audit.

## Coverage and baseline

| Surface | Coverage | Tasks |
| --- | --- | --- |
| Home, shared header and footer, help, privacy, technical guide | Chrome route checks at 320 CSS px. Existing desktop and mobile tests. Visual review of mobile home. Source review of content and navigation. | UI-108, UI-109, UI-110, UI-113 |
| Sign-in, registration entry, signed-out workspace, invitation landing and preview | Chrome on the local sign-in and issuer forms, signed-out redirect and malformed link. Synthetic signed-in session for the paste error. Source review of recovery and provider variants. | UI-101, UI-107, UI-112 |
| Signed-in workspace, file selection, invitation, approval, comparison, Tailnet, competing tabs and connection failure | Source review of UI states. Local Chrome walkthroughs and existing tests. Visual review of 320 px send setup using a synthetic account. | UI-101, UI-102, UI-105, UI-106, UI-111, UI-112 |
| File offer, destination, sending, receiving, pause, verification, completion, download, cancellation, recent transfers and restart | Source review plus local Chrome tests for verified transfer, batch download, failed verification, pending completion, refresh recovery and destination exhaustion. | UI-101, UI-103, UI-104, UI-106, UI-111 |
| Network test, support, sample file and independent verification | Chrome route checks, local discovery result and verification test. Keyboard check for Clear. Source review of result and export variants. | UI-109, UI-114 |
| Not found, rate limit, private device access card and issuer variants | Local missing-route page and email issuer form observed. Source review of the fallback pages, deployment templates and device card. | UI-107, UI-113 |

All 20 local Chrome beta tests run for the audit passed. Eleven tests in `accessibility`, `recovery`, `site`, `tailnet`, `transfer` and `verify` used local email accounts. Nine in `lifecycle`, `network`, `sample` and `workspace` used the default simulated sign-in providers where needed. At 320 px, the checked public routes had no horizontal overflow and all Help contents links resolved. Keep the distinct product identity, clear Send and Receive entry points, visible verified addresses, bilateral comparison, explicit acceptance, and the Tailnet help control that works independently of opt-in. The simplification review fails for the workspace hierarchy. The first sender action competes with an optional picker, a networking option, and a repeated four-step guide. [Browser test suite](../../frontend/beta/)

Physical phone behaviour, live Apple and Google providers, the live public Funnel route, and cross-browser assistive technology were outside the browser evidence for this audit. The private access card was reviewed through its template. The managed issuer redirects and error states were inspected in source. The acceptance-only signaling harness and Laravel's development welcome page were checked for scope. Their entry points are outside the published product routes in the supplied beta configuration.

## P1

### UI-101 — Keep keyboard focus through connection and offer changes

**Finding.** The workspace replaces controls in place as the other participant acts or a request finishes. For example, Check invitation disappears when the sender preview arrives, and Codes match disappears after confirmation. Several destination headings have no focus target or live announcement. In Chrome the malformed paste showed an alert, but its input had no association with the error. A successful flow also has to work from the keyboard. [Workspace flow](../../frontend/src/routes/app/+page.svelte#L307) · [Transfer states](../../frontend/src/lib/workspace/TransferPanel.svelte#L160)

**Pass.** In a two-browser keyboard-only run, complete paste, preview, request, approval, both code decisions and file acceptance. When a focused control is removed, focus lands on the new step heading or next logical control. Peer-driven changes are announced once without moving focus away from an active input. An invalid paste keeps the entered link editable and exposes the error through the field's accessible description. The comparison and transfer section headings remain navigable as headings.

**Fail.** Focus falls back to the document after a step, a peer-driven change is silent or interrupts typing, the paste error has no programmatic field association, or those headings disappear from heading navigation.

### UI-102 — Name the recipient in approval and decline controls

**Finding.** Approval rows display the verified email visually and repeat the same `Approve` and `Decline` button names. A screen reader's control list cannot distinguish two pending recipients. This is the point where a sender authorises access to one person. [Approval list](../../frontend/src/routes/app/+page.svelte#L400)

**Pass.** With two pending test recipients, both full verified addresses are visible and wrap at 320 px. Each approval or decline control exposes its recipient and action in its accessible name or equivalent control context available to a screen reader. Choosing the second recipient approves only that request, and the first cannot proceed to comparison.

**Fail.** Either action is ambiguous in nonvisual navigation, addresses are clipped, or the selected action applies to a different request.

### UI-103 — Make saving the next step after verification

**Finding.** A memory-backed single file has an inline Download in the file row while New transfer is offered separately. New transfer resets the transfer view and releases the engine. The UI counts a file as saved when a browser download is initiated, before RavenGate can know where it was saved or whether it finished. [Download action](../../frontend/src/lib/workspace/TransferPanel.svelte#L152) · [Completion controls](../../frontend/src/lib/workspace/TransferPanel.svelte#L195) · [Workspace reset](../../frontend/src/routes/app/+page.svelte#L233)

**Pass.** For a single memory-backed file, Download is the sole primary action after verification. For an eligible memory-backed batch, Download all as ZIP is primary and individual downloads remain available. Distinguish files verified, browser download requested, and folder copy saved. Before New transfer discards still-available memory-backed files whose downloads were never requested, offer a choice to return to saving or continue. A verified folder copy shows where it was saved. A pending completion report can be retried and verified downloads remain available.

**Fail.** A user can discard the only available copy via New transfer without that choice, the UI claims a browser download was saved based only on initiation, or a completion retry blocks an available verified copy.

### UI-104 — Show a viable recovery action for each device

**Finding.** The receiver sees Resume in previous folder whenever the browser supports the picker, even when the earlier folder or permission is missing. In a browser without destination support, recovery shows a paragraph and Cancel transfer, with no direct route back to receiving a fresh invitation. The result is more trial and error precisely when a transfer has already failed. [Recovery screen](../../frontend/src/lib/workspace/TransferPanel.svelte#L175) · [Recovery controls](../../frontend/src/lib/workspace/TransferPanel.svelte#L261) · [Permission handling](../../frontend/src/lib/transfer/controller.ts#L281)

**Pass.** Verify four fixtures: matching sender originals, a recoverable receiver folder, a missing or denied folder, and a memory-only receiver after refresh. Each presents the applicable primary action and states whether progress will resume or the batch will restart. If the previous folder is missing or denied, offer the supported restart action and explain what happens to the partial copy. The memory-only receiver has an actionable route to request or paste a fresh invitation. A resumed transfer still requires a fresh bilateral comparison and original-file or saved-copy checks as applicable.

**Fail.** The only primary action requires a destination already known to be unavailable, a recovery state offers no viable next action, or the UI implies that discarded progress will resume.

## P2

### UI-105 — Put the invitation first in sender setup

**Finding.** The send screen leads with an oversized drop zone even though files are optional before the recipient connects. At 320 × 800 CSS px the primary button started near pixel 780 and was partly below the viewport. Connection copy and the four-step sidebar repeat guidance also given in the active step. [Setup and progress guide](../../frontend/src/routes/app/+page.svelte#L288) · [File chooser](../../frontend/src/lib/workspace/ChooseFiles.svelte#L37)

**Pass.** At default text size and 320 × 800 and 1280 × 800, the empty sender setup shows Create invitation fully in the first viewport. Preparing files first is explicitly optional. Choosing or dropping files before connecting preserves the visible selection through verification. Choosing files after verification still works. The current step and one contextual help entry are available without reading a second set of instructions.

**Fail.** The primary action is clipped or buried below optional setup at either baseline, selecting files appears mandatory before an invitation, or preselected files disappear during connection.

### UI-106 — Make destructive confirmations name the action

**Finding.** Close, leave, remove recipient, replace invitation and cancel transfer all lead to buttons named Confirm and Go back. Confirmations appear below the initiating control, and their placement can put the prompt below the fold. Closing an invitation and stopping a transfer affect different people and data. [Transfer cancellation](../../frontend/src/routes/app/+page.svelte#L337) · [Share actions](../../frontend/src/routes/app/+page.svelte#L431)

**Pass.** Check each action at 320 and 1280 px, including from Recent transfers. The confirmation names what will stop or become invalid. The commit button names its action, and the default keyboard focus or first tab stop is the safe choice. Cancelling restores focus to the trigger. Opening or dismissing the prompt does not change the invitation or transfer.

**Fail.** A standalone Confirm remains, activating the prompt changes state, the prompt is missed in keyboard order, or dismissing it leaves focus without a logical target.

### UI-107 — Preserve the recipient's purpose through sign-in and errors

**Finding.** A valid signed-out invitation goes through a generic login screen. The recipient has no visible indication that signing in will return them to the invite. The form also mixes registration, account safety and installation-specific instructions. Service unavailability shows prose with no retry control. [Invitation handoff](../../frontend/src/routes/join/+page.svelte#L9) · [Sign-in](../../frontend/src/routes/login/+page.svelte#L32) · [Rate-limit page](../../backend/resources/views/errors/429.blade.php#L19)

**Pass.** Test a fresh visit to Sign in, a signed-out invitation, a denied or unverified account, a temporary session failure and sign-in throttling. The screen indicates whether the user is signing in to continue an invitation without exposing the private link, token or other account. A successful sign-in in that tab returns to the correct preview. Every error state offers an applicable retry, verification or organiser-help action. Provider and registration controls match the installation's enabled features. Support remains reachable on narrow screens.

**Fail.** An invitation becomes a generic send screen after successful sign-in, a failure has no actionable recovery, an unavailable option appears, or private invitation data is exposed by the sign-in UI.

### UI-108 — Make frequent controls easier to tap and read

**Finding.** At 320 px, all four main navigation hit boxes measured 15 px high in Chrome. The dense navigation is present across public and workspace pages. Small inline controls also include file removal and Tailnet help. The automated checks passed on the tested screens, but the current hit areas leave little margin for touch. [Shared navigation](../../frontend/src/routes/+layout.svelte#L54) · [File removal](../../frontend/src/lib/workspace/ChooseFiles.svelte#L63) · [Tailnet help](../../frontend/src/lib/workspace/TailnetHelp.svelte#L58)

**Pass.** At 320 and 390 CSS px, the primary navigation links, critical workspace actions, file removal and Tailnet help each have a measured hit area of at least 44 × 44 CSS px. This is the audit's target for those controls. At 320 CSS px and at 200% text zoom on a desktop viewport, labels wrap without overlap or clipping, focus is visible, and the page has no horizontal overflow. Advisory links that open a new tab from an active workspace disclose that behaviour.

**Fail.** Targets remain below the agreed dimensions, labels overlap or clip, focus becomes invisible, or a workspace help link unexpectedly opens a new tab.

### UI-109 — State the file path and next troubleshooting step plainly

**Finding.** The homepage uses “No cloud” and “No third-party file server” while Privacy explains identity and discovery services, optional Tailscale relay and cloud-synchronised destinations. Test network leads with “Browser preflight” and ends on candidate/STUN details, even in the local result. The unsupported workspace warning has no link or action in the main region. Support repeats recovery guidance before offering a separate generic report. [Home](../../frontend/src/routes/+page.svelte#L15) · [Privacy](../../frontend/src/routes/privacy/+page.svelte#L19) · [Network test](../../frontend/src/routes/test-network/+page.svelte#L65) · [Workspace warning](../../frontend/src/routes/app/+page.svelte#L284) · [Support](../../frontend/src/routes/support/+page.svelte#L28)

**Pass.** Home and workspace consistently explain that RavenGate does not store or relay file contents, while Privacy makes the account, connection and optional relay distinctions easy to find. For local, possible, limited and unsupported network results, the first result paragraph gives an accurate conclusion and one next action. Technical observations remain accessible behind Details and the test never claims to validate a specific recipient's path. Unsupported workspace users have a direct route to browser help. Support links to the same recovery guidance.

**Fail.** A headline implies other services can never be involved, the preflight is presented as proof of a peer connection, or an unsupported user sees only a dead-end warning.

### UI-110 — Make Help, Privacy and Technology support the reader's task

**Finding.** All three guides put Send files in the contents navigation regardless of page purpose, and the action vanishes under 730 px. The Help guide places large-project preparation above first-transfer instructions. The landing page already repeats the approval and comparison sequence in an interactive example and a separate privacy section. [Shared guide](../../frontend/src/lib/site/Guide.svelte#L9) · [Help order](../../frontend/src/routes/help/+page.svelte#L10) · [Landing walkthrough](../../frontend/src/lib/site/TransferBenefits.svelte#L13)

**Pass.** In Help, first-transfer steps and the sample are reachable from the opening view at phone and desktop sizes. Large-project, recovery, browser and Tailnet guidance retain their working deep links. Privacy leads to data handling and Technology to independent checks. Optional detail remains findable, and the workspace entry stays in the shared navigation when appropriate. The landing page presents the basic workflow once and links to the longer guide.

**Fail.** The Send files action competes with the main purpose of Privacy or Technology, an existing documented deep link breaks, or first-transfer instructions require scanning large-project material first.

### UI-111 — Separate new transfers, history and advanced settings

**Finding.** Recent transfers only appears after a nonempty response or error. Rows identify a share with an abbreviated ID and expiry, and multiple Reopen buttons share the same name. In active transfers the upload cap and battery option sit in the main path on every sender phase. [Recent transfers](../../frontend/src/lib/workspace/RecentShares.svelte#L49) · [Sender controls](../../frontend/src/lib/workspace/TransferPanel.svelte#L247)

**Pass.** At initial setup, a stable Recent transfers entry distinguishes loading, empty, current and completed states. With two open shares in the same role, a tester can identify the correct one by a human-readable time or other permitted context, and Reopen and Close are distinguishable by keyboard and screen reader. No filenames or comparison codes are added to history. Upload rate and battery options remain available under a secondary control while Pause, Resume and the primary transfer action stay visible when applicable.

**Fail.** An empty or unavailable history is indistinguishable from a missing feature, repeated actions are ambiguous, or hiding optional settings also hides a necessary transfer control.

### UI-112 — Distinguish the private invitation, comparison code and Tailnet consent

**Finding.** The sender sees a copyable invitation and a standalone Join code in the same action group, but Receive files accepts only the full link. Both participants then see a different short code. On the normal sender screen Tailnet competes with invitation creation, although it applies only to participating Tailscale users. [Invitation and comparison](../../frontend/src/routes/app/+page.svelte#L384) · [Tailnet disclosure](../../frontend/src/lib/workspace/Tailnet.svelte#L7)

**Pass.** A normal invitation clearly asks the sender to share the full link. Copy success and manual copy fallback are available to keyboard and touch users. Explain the separate comparison code at the point it appears, using the same terms in the Help guide and workspace. Tailnet is secondary and off by default. Selecting it clearly states the practical relay consequence before consent, and both parties still explicitly consent before a Tailnet connection.

**Fail.** The UI suggests a standalone code can join a share, a clipboard failure leaves no usable fallback, or either party can proceed with Tailnet without seeing and accepting the relay disclosure.

## P3

### UI-113 — Give deployment entry and fallback pages a consistent way forward

**Finding.** The private device card teaches manual paste as its only receive path, while Help also supports opening the full link. The local fallback returned HTTP 200 for an unknown path and displayed the application's error page. The device proxy uses its own default 404. The end user can encounter different pages and recovery options across profiles. [Access card](../../deploy/funnel/access.html#L25) · [Svelte fallback](../../frontend/src/routes/+error.svelte) · [Device proxy](../../deploy/funnel/nginx.conf.template#L137)

**Pass.** With the card template populated by dummy values, a 320 px user can use the address or scan the QR and follow the direct invitation or paste path. The access card and its test credentials stay private. Under both supported mount paths, unknown public routes give an accurate not-found message and origin-correct Home and Help links. Verify HTTP status where the deployment can route unknown pages at the server.

**Fail.** The card presents paste as mandatory, fallback links leave the application or drop its mount path, or server-routed missing pages respond as successful content.

### UI-114 — Clarify local verification and support exports

**Finding.** The verifier accepts a reference with no file selected while foregrounding the hash variation and an optional field, which makes the two common jobs harder to distinguish. After keyboard Clear, Chrome moved focus to the document body. The support page offers a report containing browser family and time alongside advice to download the more detailed transfer log, but neither action is described by its useful outcome in the button label. [Verifier](../../frontend/src/routes/verify/+page.svelte#L63) · [Sample file](../../frontend/src/lib/site/SampleFile.svelte#L22) · [Support report](../../frontend/src/routes/support/+page.svelte#L36)

**Pass.** On desktop and mobile a user can compute or copy a local fingerprint without a reference, verify a copy with an entered reference, or open the sample check with its reference prefilled. The display distinguishes invalid input, ready to compare, match and mismatch. Clear or Cancel returns focus to Choose file. Support identifies which export contains transfer timings and which contains browser context before either download. The support report excludes account details, codes and filenames. The public verifier does not send file or fingerprint inputs.

**Fail.** Clear or Cancel loses focus, a user cannot tell what is needed to get a comparison result, the sample loses its reference, or either tool exposes data beyond its stated purpose.
