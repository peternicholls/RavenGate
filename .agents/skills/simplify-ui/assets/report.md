# Visual and usability audit of [product]

[Identify the task, what dominates the screen, what should dominate and the most useful design change. State the evidence available.]

## Screen-by-screen critique

Repeat for each page or distinct view. Describe concrete visual relationships and their effect. Mark missing evidence explicitly.

### [Page · state · viewport · screenshot or direct observation]

- **First glance** — [actual attention order, intended task, obvious next action]
- **Layout** — [grouping, alignment, density and first viewport]
- **Type and copy** — [scale, emphasis, readability and exact copy edits]
- **Visual identity** — [colour, contrast, decoration, useful brand features and noise]
- **Interaction** — [discoverability, keyboard, touch, feedback and recovery]
- **Adaptation** — [specific changes across widths, themes and related screens]
- **Design decision** — [what to keep, remove, restyle or reposition and why]

## Coverage

| Page or route | Role and task | States inspected | Visual evidence | Finding IDs or result |
|---|---|---|---|---|

List inaccessible routes, sampled variants and missing evidence. Include pages where no change was justified.

## Priorities

| ID | Priority | Affected screens and users | Observed problem and consequence | Proposed or applied fix | Pass condition | Status |
|---|---|---|---|---|---|---|

For each significant issue, give reproduction steps, evidence location, cause or hypothesis, trade-off, why the change helps and actual verification result. Link common findings across pages.

## Changes and rationale (implementation only)

Group by finding ID. Distinguish proposed and applied work. Include exact old and new wording, elements removed or deliberately retained, shared components reused or consolidated, affected callers and obsolete code removed.

## Verification

| Page, state and theme | 1440 | 1280 | 1024 | 768 | 390 | Before and after evidence |
|---|---|---|---|---|---|---|

Record heights, browser, zoom, data conditions and any additional sizes. Link matched images where available.

| Journey or check | Expected | Observed | Result | Evidence or blocker |
|---|---|---|---|---|

Include interaction and accessibility checks. Add regression and project checks only for implementation or verification. Separate pre-existing failures and regressions.

## Decisions and gaps

Give unresolved issues, remaining risk and the smallest next verification step. For a structural decision, compare three sketches by task, benefit, cost and risk. Recommend one and identify the decision needed.
