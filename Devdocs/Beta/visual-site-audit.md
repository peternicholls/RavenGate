# RavenGateQ · Visual site audit

27 December 2026 · Local beta · Project simplify-ui · UI only · Baseline and implementation results

**Put the comparison verdict beside the chosen file.** The verifier asks “Does your copy match?” but the first answer users see is a long fingerprint and a Copy button. In a mismatch test, no viewport showed the complete warning without scrolling. This is the clearest place where visual priority could change a decision.

The home page gets the order right. Its two-line promise, paired actions and device illustration explain what to do before asking people to read. Keep the raven mark, dark navy type, orange emphasis, thin dividers and restrained line illustrations. The biggest gains elsewhere come from grouping feedback with its control and writing for the person currently using it.

## Screen review

Each linked sheet shows four panels in reading order. Within each panel the laptop and phone are above the 1440, 1024 and 768 views. The 404 strip uses the same five widths in sequence. These are reduced screenshots. Selected original sizes are linked under the tasks. Visual attention order is a design judgement.

| Screen and state | First glance, layout and interaction | Decision |
|---|---|---|
| [Home, /](evidence/visual-27/entry.jpg) | Orange second line leads to Send and outlined Receive, then the two devices. At 390 the drawing moves underneath both actions. The trust strip becomes a readable list. | Keep both entry points. Both buttons end at y=476 on the short laptop and 421 on phone. |
| [Home, Audio, Compare and FAQ](evidence/visual-27/journey.jpg) · [footer](evidence/visual-27/details.jpg) | Audio gains an underline and format examples. Five icons wrap into two rows on phone. Compare uses a dark selection beside the two people. The FAQ expands in place above a strong navy closing panel. | Keep the examples and disclosure controls. The active step has more contrast than the file type but both are identifiable. |
| [/login, normal and denied](evidence/visual-27/entry.jpg) | Large heading, test notice, navy email action. On denial, two tinted notices have equal weight. Account help nearly touches the next heading. At 390 the safety column moves below sign-in. | UI-124. Keep the test warning and distinct registration action. |
| [Receive files → /join → /login](evidence/visual-27/receive-1280.jpg) | The heading correctly recalls receiving. The intro switches to sending and the bold safety heading addresses the sender. On laptop both instructions are visible together. | UI-122 |
| [/join with incomplete link](evidence/visual-27/entry.jpg) | Compact heading, single highlighted explanation and Open workspace remain grouped on phone. The instruction to ask for the complete link is clear. | Keep. No further decoration needed. |
| [/app, Send](evidence/visual-27/workspace.jpg) · [Tailnet help](evidence/visual-27/details.jpg) | Verified address and direction precede the orange invitation action. The dashed picker is large but secondary. Choose files ends at y=759 on a 720-high laptop. The main invitation button ends at 436. Help overlays the picker and fits the phone. | Keep invitation first and help optional. Scrolling to optional files is acceptable here. |
| [/app, Receive error](evidence/visual-27/paste-390.jpg) | Orange notice appears above the direction switch, title and explanation. The field retains the bad value but the correction looks like a workspace-wide warning. Desktop adds a second “Check invitation” in the step guide. | UI-123 |
| [/app, two files and recent invitations](evidence/visual-27/workspace.jpg) | Compact file rows keep sizes aligned when a long name wraps. Removing one jumps to the direction switch. Recent transfers has its own scrolling area. Two expanded decisions compete for attention. | UI-116 and UI-117 |
| [/help](evidence/visual-27/reading.jpg) | “Your first transfer”, contents and Try a test file offer a low-risk start. The left index turns into four lines of links on phone. Create and save test file still fits at y=803. | Keep the sample and its separate check link. |
| [/privacy](evidence/visual-27/reading.jpg) | The question heading leads into three numbered checks. Bold lead-ins break up the longer phone paragraphs. The compact contents remain distinguishable by underlines. | Keep the numbered checks. |
| [/technical](evidence/visual-27/reading.jpg) | The plain-language heading and contents precede denser prose. At 390 the text column becomes the full usable width. Inline links retain the brand accent. | Keep separate from first-transfer instructions. |
| [/support](evidence/visual-27/reading.jpg) | “Get help.” and a broad gap precede the first practical instruction. The recovery link is visible. Test network ends at 785 on laptop and 866 on phone. | UI-125. Keep interruption guidance first. |
| [/test-network, idle and failed start](evidence/visual-27/tools.jpg) | Clear orange Run action, quieter explanation and expandable details. The orange rule draws attention to misleading network advice after a simulated browser failure. Details stack below the action on phone. | UI-118 |
| [/verify?sample=1, ready and mismatch](evidence/visual-27/tools.jpg) · [scrolled result](evidence/visual-27/details.jpg) | The clear Choose file action gives way to a large SHA-256 heading and wrapped value. The actual verdict follows Copy, a reference field and sample explanation. The right column becomes secondary reading on mobile. | UI-121 |
| [Missing page](evidence/visual-27/error.jpg) | Error number, clear heading and strong Return home action work at every width. Help almost touches the button. The footer wraps without covering either action. | UI-126 |

## Ranked development tasks

Baseline priorities. See the implementation record below. P1 is a potentially missed decision, P2 covers repeated friction or misleading guidance, P3 covers local polish. Existing IDs refer to the [previous backlog](ui-reaudit.md). Only reproduced items from that list are carried forward. Check each proposed treatment at all five sizes with the same sample state.

### P1 · UI-121 · Show the comparison outcome first

Open the sample verifier and choose a three-byte text file containing abc. Compare [laptop](evidence/visual-27/mismatch-1280.jpg), [phone](evidence/visual-27/mismatch-390.jpg) and [phone after scrolling](evidence/visual-27/answer-390.jpg). Move the verdict directly under the filename, ahead of the fingerprint. Keep the full value available to copy.

**Pass** — From the top of the page, with the short sample filename, a complete “Files match” or “Files differ. Check the original before using this copy.” appears without scrolling at each size. The result is announced once and uses words as well as colour. Without a reference, show the fingerprint without a verdict.

**Fail** — Copy appears before the result, the result is clipped or off screen, or a missing reference looks like a successful comparison.

### P2 · UI-122 · Address the recipient throughout sign-in

Choose Receive files on Home. [The heading and safety panel disagree](evidence/visual-27/receive-1280.jpg). Replace “Check who’s receiving your files.” with “Check who’s sending the files.” Replace “You decide who gets access.” with “Check the sender’s verified email before requesting access.” Replace “before sending anything” in the introduction with “before you connect”.

**Pass** — The receiving heading, introduction and safety advice agree on the recipient’s role on desktop and mobile. Keep the short-code comparison guidance and sender-specific advice on the sending path.

**Fail** — A recipient is told to approve another person or decide who receives their files.

### P2 · UI-116 · Show one decision in Recent transfers

Reopen Tailnet invitation A, then select Close on B. [The two prompts share a scrolling list](evidence/visual-27/decision-390.jpg). On phone the first invitation’s name can scroll away while its Continue button remains above the second decision. Keep the active reference with the confirmation.

**Pass** — Only B’s confirmation remains. It names B and shows Close invitation and Keep open together. Keep open returns focus to B. Reopening A starts with an unchecked box.

**Fail** — Both decisions persist, the target is ambiguous, or an abandoned choice remains selected.

### P2 · UI-117 · Keep keyboard focus in the file list

In [Send with two files](evidence/visual-27/workspace.jpg), press Enter on the first Remove. Focus moved to Send files above the picker, forcing another trip through setup.

**Pass** — Focus stays on the adjacent Remove button, or Choose files after the last removal. Clear all also returns to Choose files. The visible file count and total reflect the remaining rows.

**Fail** — Focus returns to the direction switch or page body, or the summary disagrees with the list.

### P2 · UI-123 · Place paste guidance beside the invitation field

Enter “incomplete” and choose Check invitation. Move the [distant notice](evidence/visual-27/paste-390.jpg) beside the field. Suggested wording is “Paste the full invitation link. The short code is for comparison.”

**Pass** — The field, retained value, message and retry button can be seen together. The field exposes the message to assistive technology. Editing clears obsolete feedback.

**Fail** — The user must look above the direction controls to find the correction or retype the entire value.

### P2 · UI-118 · Distinguish a test that did not start

Simulate a browser unable to start the network check. [The result](evidence/visual-27/tools.jpg) says “Direct transfer may fail on your network.” Replace it in this state with “This browser couldn’t run the test. Try again or use another browser.”

**Pass** — The failed-start message and Run again are clearly paired. Retry replaces stale advice with progress. A completed but inconclusive test has distinct wording.

**Fail** — The failed-start screen directs the user to change networks or contact IT about network restrictions.

### P3 · UI-124 · Separate account denial from local trial information

Open [denied sign-in](evidence/visual-27/denied-390.jpg). Group Account help with the denial. Give the local test reminder a quieter treatment and visible space before the next heading.

**Pass** — One warning dominates. Its help link sits closer to the warning than to Choose a sign-in method. The local test restriction remains legible before the email action.

**Fail** — Two notices still look equally urgent or the help link reads as part of the next heading.

### P3 · UI-125 · Bring troubleshooting controls into view

On [Support](evidence/visual-27/reading.jpg), reduce the gap between the intro and Transfer interrupted. Keep the 30-second advice and recovery link intact.

**Pass** — Both the recovery link and complete Test network button fit at 1280×720 and 390×844 at default text size without shrinking body type or controls.

**Fail** — A button is cut off, or the change hides the interruption instructions.

### P3 · UI-126 · Separate the two 404 exits

On the [phone fallback](evidence/visual-27/missing-390.jpg), Help starts about four pixels after Return home. Use the spacing of the paired home actions.

**Pass** — At least 12 CSS px separate the actions horizontally or vertically, with distinct keyboard focus indicators and no overflow.

**Fail** — The link still appears attached to the button or either focus outline is obscured.

## Verification and gaps

Chrome 159 on localhost:9443, light appearance, 100% zoom. Synthetic session, two dummy invitation rows, sample reference and disposable file. Each of 25 captures per width was reviewed in the sheets above, including alternate scroll positions. The second visual pass compared action placement, wrapping and feedback. No timed user research.

| Measured check | 1440×844 | 1280×720 | 1024×844 | 768×844 | 390×844 |
|---|---:|---:|---:|---:|---:|
| Document overflow in captured states | None | None | None | None | None |
| Mismatch top–bottom, CSS px from page top | 881–937 | 860–916 | 812–894 | 824–906 | 890–972 |
| Verdict visibility without scrolling | Hidden | Hidden | Partial | Partial | Hidden |

**Passed in the sample** — Home file-type switch, example step selection, FAQ expansion, receive intent in the sign-in heading, retained invalid invitation, verifier Clear returning focus to Choose file. Reduced motion was enabled for the home interaction walkthrough. No claim of motion compliance.

**Failed** — Verdict visibility, keyboard removal focus, simultaneous history decisions, recipient wording and failed-start guidance. Remaining spacing and grouping items are design judgements.

**Untested** — Live provider screens, real invitation approval, two-device comparison, active transfer, recovery and completion, rate-limit page, physical touch, zoom and screen-reader output. The local fixtures stop before a real exchange. The baseline review used no live invitations, account changes or application edits. This audit does not establish release readiness.

## Implementation and verification · 27 December 2026

The nine tasks above are implemented locally. The original screenshots and criteria remain as a baseline. No deployment or release acceptance.

| Work in priority order | Before | After | Local result |
|---|---|---|---|
| UI-121 · Verdict directly below filename | [Laptop](evidence/visual-27/mismatch-1280.jpg) · [Phone](evidence/visual-27/mismatch-390.jpg) | [Laptop](evidence/visual-27/after/mismatch-1280.jpg) · [Phone](evidence/visual-27/after/mismatch-390.jpg) | Both verdicts fully visible at five widths. One atomic status for the verdict. Speech untested. |
| UI-122 · Recipient guidance | [Login](evidence/visual-27/receive-1280.jpg) | [Login](evidence/visual-27/after/receive-1280.jpg) | Receive journey names the sender. Default sign-in retains approval guidance. |
| UI-116 and UI-117 · One recent action, adjacent removal focus | [Workspace](evidence/visual-27/workspace.jpg) | [Workspace](evidence/visual-27/after/work.jpg) | Close B dismissed A, Keep open restored focus, reopening required fresh consent. Middle, last, only and Clear all keyboard cases passed. |
| UI-123 · Field-level correction | [Phone](evidence/visual-27/paste-390.jpg) | [Phone](evidence/visual-27/after/paste-390.jpg) | Value retained, accessible description present, editing cleared the alert. The [GOV.UK error pattern](https://design-system.service.gov.uk/components/error-message/) informed the field association. RavenGate keeps its own notice styling. |
| UI-118 · Failed test start | [Network](evidence/visual-27/tools.jpg) | [Network and entry states](evidence/visual-27/after/other.jpg) | Simulated browser error now offers retry. A retry cleared stale advice. |
| UI-124 · Account help grouped with denial | [Phone](evidence/visual-27/denied-390.jpg) | [Phone](evidence/visual-27/after/denied-390.jpg) | One tinted warning with help inside. Local trial reminder remains visible. |
| UI-125 · Shorter Support layout | [Guides](evidence/visual-27/reading.jpg) | [Support](evidence/visual-27/after/support.jpg) | Test network now ends at 692 px on laptop and 747 px on phone. |
| UI-126 · Separate fallback actions | [Phone](evidence/visual-27/missing-390.jpg) | [Phone](evidence/visual-27/after/missing-390.jpg) | 1rem gap with wrapping. Local browser fallback only. |

| Mismatch position in CSS px | 1440×844 | 1280×720 | 1024×844 | 768×844 | 390×844 |
|---|---:|---:|---:|---:|---:|
| Revised top–bottom | 539–596 | 518–575 | 470–527 | 482–564 | 548–630 |

Rebuilt static site, isolated Chrome 159, synthetic account and invitation data, same light appearance and zoom. No horizontal document overflow observed. Svelte checks passed without warnings, production build succeeded and 193 unit tests passed. Four focused Chrome tests passed in preview across [verification](../../frontend/beta/verify.spec.ts), [workspace](../../frontend/beta/visual-workspace.spec.ts) and [network retry](../../frontend/beta/network.spec.ts). The two-device sample assertion was updated but that flow was not run. Physical touch, live identity, other browser engines and assistive technology remain unverified.

### UI-121 · Revised layout

The [latest five-width comparison](evidence/visual-27/after/order.jpg) supersedes the earlier verifier screenshots and measurements. Both columns now start without a horizontal rule. The selected filename, verdict and fingerprint precede all three buttons. Build, Svelte checks and both Chrome verifier tests passed. Clear returned focus to Choose file.
