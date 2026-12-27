# RavenGateQ UI-only audit and development backlog

27 December 2026 · simplify-ui · audit only · `003-beta-launch` working tree based on `5366f15`

**Scope** — Visual hierarchy, layout, labels, control states, keyboard focus and accessible feedback. All tasks are proposals. They extend the [earlier review](ui-audit-tasks.md). Authentication, network operation, file handling and service behaviour are outside this review.

P1 covers missing warnings at consequential choices. P2 covers confusing actions, recovery messages and keyboard friction. P3 covers secondary feedback. Assess all pass conditions using sample screen states.

## P1

### UI-115 · Make the download warning consistent across exit controls

**Source review · UI-103 follow-up.** [New transfer](../../frontend/src/lib/workspace/TransferPanel.svelte#L308) offers Return to downloads when files remain. The [header Sign out control](../../frontend/src/routes/+layout.svelte#L39) has no equivalent warning. The consequence is easy to miss when the download list is off screen.

**Pass** — In a recipient view with one of two downloads requested, Sign out presents a warning naming the remaining copy count. Return to downloads receives focus and restores the list. The alternative clearly names Sign out. Repeat with two outstanding downloads and while confirmation is pending. No outstanding-download warning appears for folder-only or fully requested batches. Wording distinguishes requested from saved.

**Fail** — Either exit omits the warning, the count is wrong, the safe option is hard to reach by keyboard, or the message claims a requested download was saved.

## P2

### UI-116 · Keep one recent invitation decision active

**Reproduced.** In [Recent transfers](../../frontend/src/lib/workspace/RecentShares.svelte#L76), Reopen Tailnet invitation A then Close B. Chrome exposed Continue with Tailnet and Close invitation simultaneously. On A alone, check consent, choose Close then Keep open. Continue returned enabled. Independent close and reopen state leaves old choices active. No close was submitted.

**Pass** — With two rows, switching action or row dismisses the previous choice. Keep open returns focus to that row’s Close button. A new Tailnet prompt starts unchecked. The confirmation identifies the row by displayed reference and role. A sample failure shows retry beside the affected row.

**Fail** — Two decisions coexist, an old checkbox selection reappears, focus loses the row, or confirmation or retry is ambiguous.

### UI-117 · Keep file removal local to the selection

**Reproduced focus failure and source naming risk.** Select two files in Send, focus the first Remove and press Enter. Chrome moved to Send files above the picker. [Step focus](../../frontend/src/lib/workspace/stepFocus.ts#L16) falls back to the first enabled control. [ChooseFiles](../../frontend/src/lib/workspace/ChooseFiles.svelte#L61) displays relative paths but names Remove by basename. Keyboard and voice users can lose their place or confuse two copies.

**Pass** — In setup, connected selection and sender recovery, add a folder containing A/report.txt and B/report.txt. Each Remove name includes its displayed path. Removing A leaves B and the correct count and bytes. Focus follows the next Remove, then the previous one if last, then Choose files when empty. Clear all returns there too. Repeat with ordinary files. Preserve focus handling for actual step changes.

**Fail** — Controls sound identical, counts go stale, or focus jumps to direction controls, the page body or an unrelated heading.

### UI-118 · Distinguish an incomplete network test from a negative result

**Reproduced with a simulated browser error.** [Test network](../../frontend/src/routes/test-network/+page.svelte#L32) recommended another network or IT assistance when the test could not start. This wording implies a result the user never received.

**Pass** — In a failed-start view, announce “The browser couldn’t run the test” with browser guidance and a keyboard-accessible Run again button. During retry, replace old details with progress. Give completed checks with no usable result a distinct message.

**Fail** — A failed start is attributed to network restrictions, stale details survive retry, or the result cannot be reached by keyboard.

### UI-119 · Match locked-share sign-in prompts to the available choices

**Conditional source risk.** The locked sender’s [Sign in again](../../frontend/src/routes/app/+page.svelte#L404) points specifically to email. The [sign-in screen](../../frontend/src/routes/login/+page.svelte#L53) can omit email. The generic link label hides this difference.

**Pass** — Compare locked sender and sign-in views with email only, multiple methods, an alternative only and no methods. A direct link names its method. A generic link leads to the available choices. With none, display Account help. Check visible labels and accessible names.

**Fail** — A prompt advertises an absent method, a generic label hides an email-only destination, or the empty state offers no help.

## P3

### UI-120 · Clear contradictory fingerprint copy feedback

**Source risk.** [Verify a file](../../frontend/src/routes/verify/+page.svelte#L51) sets Copied on success and a manual-copy error on rejection. Neither attempt clears the opposite result. A normal local copy succeeded in Chrome.

**Pass** — On the same file, simulate denied then allowed clipboard writes and reverse the order. Each attempt exposes only its latest outcome to sighted and screen-reader users. On denial the fingerprint stays selectable. Choosing another file clears both states and preserves the optional comparison reference.

**Fail** — Copied appears alongside a manual-copy warning, a retry leaves stale feedback, or comparison input is lost on file replacement.

## Coverage and baseline

[Mobile first viewports](evidence/ui-reaudit-390.jpg) in reading order match the first eleven rows. Chrome 159.0.8154.113, loopback HTTPS port 9443, default light appearance, 100% zoom. Session and recent-share API responses were intercepted locally. The login fixture offered email and registration. No public trial or real account was used. Source refers to the working tree. Exact deployed bundle parity was not established.

| Route | Rendered sample and source review | Result |
|---|---|---|
| / | Send and Receive, illustration and trust cues | Keep both paths visible |
| /help | Contents, sample entry, send, receive, comparison, recovery, browsers and Tailnet | All local fragment targets present |
| /technical | Contents, route, code, data, recovery and inspection | All local fragment targets present |
| /privacy | Contents, checks, records, retention and limits | All local fragment targets present |
| /support | Recovery, network, account and report instructions | Keep report distinct from transfer log. Export untested |
| /test-network | Idle and simulated failed start. Result variants in source | UI-118 |
| /verify and ?sample=1 | Prefill, three-byte local file and copy | UI-120 |
| /login | Email, registration entry, denied query and account help. Provider variants in source | UI-119 |
| /join#bad | Incomplete link alert and workspace exit. Valid link and blocked storage in source | Keep recovery action |
| Unknown URL | HTTP 404, Home and Help | Passed on loopback |
| /app | Sender setup, picker, Tailnet help, populated history, close and reopen, receive and invalid paste | UI-116–117. Escape returned to About Tailnet Mode. Invalid paste showed corrective alert |
| /app connection states | Source only. Preview, pending requests, approval, decline, following tab, lock, code comparison, failure and end | UI-119. Retain verified addresses and two-sided confirmation |
| /app transfer states | Source only. Offer, destination, progress, rate, pause, verification, connection details, recovery, cancellation, confirmation and downloads | UI-115, UI-117 |
| Shared header and footer | Navigation, account controls and workspace guide links. Pending logout in source | UI-115. Keep help links from replacing an active transfer |
| Deployment surfaces | Source only. [429](../../backend/resources/views/errors/429.blade.php), [trial card template](../../deploy/funnel/access.html), [issuer styling](../../deploy/local/theme/login/resources/css/ravengate.css) | No new finding from templates. Issuer forms, hosted fallback and provider redirects unverified |

**Responsive checks passed for initial document width only.** Each of the first eleven rows had zero excess scroll width at 1440×844, 1280×720, 1024×844, 768×844 and 390×844. The matrix used the sample verifier, default login and sender setup. At 390 the invitation action preceded optional file selection. The workspace primary button measured 45.5 CSS px high in Figtree. The shared [theme](../../frontend/src/lib/site/theme.css), PageIntro, Guide and [workspace styles](../../frontend/src/routes/app/workspace.css) maintain a recognisable hierarchy. No visual redesign proposed. The second review prioritised action placement, wording and recovery over removing useful trust cues.

**Limits.** Sampled Chrome accessibility snapshots and keyboard interactions. No full screen-reader, physical touch, enlarged text, motion, alternate browser, two-peer or live provider run. No timed user study. Development signaling harness and framework welcome view excluded from published product scope. Build and regression suites were not run for this documentation-only audit. No after images or implementation acceptance claimed.
