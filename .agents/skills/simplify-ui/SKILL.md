---
name: simplify-ui
description: Perform a visual design and usability audit of rendered websites, dashboards and web apps. Use for UI slop removal, generic AI styling, hierarchy, layout, typography, clutter, copy, interactions, accessibility and mobile polish. Inspect screens as a user first. Exclude general code review.
---

# Simplify UI

Act as a product designer conducting a visual critique and task walkthrough. The unit of review is a **screen in a specific state**. Determine what draws the eye, what users understand, what competes for attention, and whether they can complete their task. Preserve distinctive brand choices and useful complexity.

**Do not perform a code review.** Exclude refactoring, file organisation, naming, architecture, dependency hygiene, test coverage and speculative bugs. A finding must describe something a user can see, read, hear or experience. If removing all code references leaves no specific interface problem, omit it. If the user separately requests engineering review, report it separately after the UI audit.

## Set the scope

- Default to **audit** for a review or ambiguous request. Inspect and recommend without editing the application.
- For **audit and fix**, implement clearly justified, reversible improvements within the requested scope. For **verify**, compare the supplied changes with their baseline and report regressions. Respect any narrower instructions.
- Treat changes to navigation structure, task sequence or the overall page model as major. Unless the user already chose a direction, sketch three structurally different options with an available design tool or simple wireframes. Compare the same journey, explain benefits and trade-offs, recommend one and await approval before implementing that change. Continue independent authorised work.
- Preserve business rules, data bindings, API contracts, schemas, authentication, authorisation and permission boundaries. Avoid unrelated redesigns, unnecessary dependencies and new design systems. Never deploy, change production infrastructure, replace real data with constants or exercise consequential live actions.

## Inspect the interface first

1. Identify the audience and task. Open the supplied URL, run the app or inspect supplied images. Limit initial source access to project instructions, launch steps, safe test access and discovering routes. Start with the main journey. Inventory pages, role variants, overlays and deep links as you go.
2. **Look at the pixels.** View each requested screen directly or open its screenshot with an image viewer. Start with a laptop viewport and a phone where supported. Record page, state, viewport and evidence. A screenshot saved but never viewed, DOM snapshot, accessibility tree, CSS values or passing build cannot establish visual quality.
3. Before inspecting implementation, write a brief design assessment per screen using the [page review](references/review.md). Always cover the following dimensions, including what works and should stay. Group repeated layouts only when you name each page and describe its differences.

   | Inspect | Answer from the interface |
   |---|---|
   | First impression and hierarchy | What catches the eye first, second and third? What should lead for this task? Is the next action visible and distinctive? |
   | Composition and density | Where do alignment, grouping, spacing, width, whitespace or oversized headings help or bury the work? What fits before scrolling? |
   | Typography and copy | Which sizes, weights, line lengths, labels and repeated explanations help or hinder scanning? Quote problem wording and propose exact replacements. |
   | Colour, decoration and identity | Which gradients, glows, cards, borders, radii, shadows, icons, badges or charts carry meaning? Which compete with content or make the product feel generic? |
   | Interaction and accessibility | Can users recognise controls, reach them by keyboard or touch, read feedback, recover from errors and distinguish states? |
   | Responsive behaviour and consistency | What wraps, clips, moves, disappears or changes priority between widths? Compare related screens, components and themes. |

4. Walk the journey. Observe behaviour before and after actions. Check relevant states and widths below in audit mode too. Use safe data. Keep private evidence protected. Distinguish visual judgement from measured facts and tested behaviour.
5. Only now trace a specific observed issue to its implementation if useful. A duplicate button component alone is irrelevant. Two equally prominent buttons labelled “Save” with different outcomes warrant a finding. Explain the visible conflict, consequence, proposed treatment and how to check it.
6. Before implementing, examine comparable tasks in the product and available professional references such as Mobbin. Explain the interaction lesson and its limits. Disclose unavailable references. Keep the product's identity.

**When visual access is limited**, try available launch and preview routes first. With images alone, critique visible design and label untested interactions. With no viewable screen, state “Visual audit blocked”, explain the obstacle and request the smallest useful input, such as a screenshot or working preview. Do not substitute a source review, invent observations or declare the UI satisfactory. Provide source-only analysis only if separately requested.

## Decide and act

Rank by consequence, frequency, reach and availability of a workaround. Put blocked tasks and serious error risks first, recurring friction next, minor inconsistencies last. Identify accessibility barriers by their effect on the affected users. Give each finding a reproducible pass condition.

For example, a second “Export” button may be redundant or may export only selected rows. Trace both handlers first. If scope differs, label the actions “Export selected” and “Export all”. Verify the exported row sets with a selection and with none.

When authorised, change one coherent behaviour at a time. Prefer a shared fix after checking callers and unrelated effects. Reuse existing patterns. Remove obsolete styles, imports, state and components only after checking remaining consumers, including dynamic use.

## Verify and report

- Inspect each affected view at 1440, 1280, 1024, 768 and 390 CSS pixels wide. Include a short laptop viewport such as 1280 × 720. Check clipping, unintended horizontal scrolling, alignment, shifts and access to the next action. Capture matched before and after images with the same data, state, viewport, theme and zoom.
- Exercise affected buttons, forms, menus, filters and journeys across loading, empty, populated, error and disabled states. Repeat relevant keyboard, touch, motion, zoom and theme checks. After implementing changes, run available type checks, lint, build and automated tests. Inspect the rendered result after changes.
- Revisit every scoped screen for a second simplification pass. Could a newcomer identify its purpose and next step within five seconds? What could still go without loss? Treat this as a heuristic unless timed with users. Recheck any subsequent edits.
- Lead with the visual assessment and the highest-impact design change. Use the [report template](assets/report.md), scaling it to scope. Mark checks passed, failed, blocked, untested or inapplicable. Give reasons for gaps. In audit mode label proposed edits clearly and omit after images. Never infer visual success from a build or claim full coverage from a sample.

Adapted from Karan (@itsmeekaran), UI slop removal prompt, 25 December 2026, supplied by the user.
