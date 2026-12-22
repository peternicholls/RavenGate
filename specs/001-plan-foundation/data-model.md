# Phase 1 — evidence model

Use reviewable Markdown tables and CSV in Devdocs. No runtime database is created in this sprint.

| Record and key | Required values and relations | Invariant |
|---|---|---|
| Obligation (source section + clause) | text locator, requirement IDs, responsible role, phase, sprint, release, check, disposition | Many-to-many. Split compound clauses. Exclusions carry reason and review gate. Every ID resolves backwards. |
| Decision (ADR number) | context, options, rationale, consequence, evidence IDs, owner, status, due sprint | Proposed → accepted, spike or deferred. Spike requires experiment and stop rule. Deferred requires revisit point. Neither may hide a Phase 002 dependency. |
| Run (experiment + attempt) | revision, environment, synthetic input, expected and actual result, redacted evidence path, operator, date | Planned → pass, fail or inconclusive. Preserve prior attempts. Missing observation cannot pass. |
| Threat (TH number) | asset, trust boundary, scenario, control IDs, residual risk ID | Every threat has preventive or detective coverage and a failure response. |
| Control (CT number) | requirement, owner, negative scenario, expected denial, evidence or scheduled sprint | Distinguish tabletop from runtime verification. |
| Risk (R number) | likelihood and impact 1–3, trigger, owner, mitigation, contingency, due date, blocker flag | Rank by product then impact then ID. Open → mitigated or explicitly accepted by the owner with rationale. No waiver of constitution. |
| Owner decision (package revision + responsibility) | owner, date, evidence paths, decision, conditions, capacity record | Pending → accepted or held. A revised package requires a renewed owner decision. Decision log references a frozen manifest excluding the log itself. |

The package joins the obligation map to decisions, runs, controls, risks and the ten Sprint 2–3 deliverables. Multiple checks may share evidence. Broken references keep the package on hold.

## Trace exchange

The owner makes two sequential passes over clauses using shared stable section and clause IDs, preserves differences, then reconciles them explicitly in evidence/trace.md. The first pass produces obligations.csv and the second produces trace.csv. Both use UTF-8 CSV, one row per atomic obligation, headers below. Only trace.csv adds the final field.

```text
obligation_id,source,disposition,reason,owner,phase,sprint,acceptance,release,requirement_ids
```

Use mapped, excluded or deferred. Give a reason and revisit gate for exceptions. Use the phase and sprint of the review for exclusions. List multiple requirement IDs separated by semicolons. Record exact source locators. In the second pass, compare the meaning of each referenced requirement with its clause and check. The validator checks matching fields and references, not semantic accuracy.

## Threat, privacy and risk review

Inventory actors, sensitive assets, entry points and boundary crossings across browser, issuer, control plane, database, logs, CI and storage. For each crossing consider misuse, unauthorised disclosure, modification, denial, impersonation and loss of accountability. Include stale approvals, cross-share access, duplicate tabs, stored evidence leakage and unsafe recovery. Document non-applicable classes with reasons. Every applicable scenario needs a control, expected denial or safe recovery, negative check, evidence level and residual owner.

For claims, journal, audit, metrics and experiment records document purpose, minimum fields, permitted reader and writer roles, retention maximum, deletion event, backup expiry, deletion verification and executor. Security must approve actual periods before collection. Keep synthetic studies anonymous. Limit audit records to event, timestamp and share-ID hash. Never persist raw credentials or file content in evidence.

Score all candidates before selecting ten. Likelihood 1 requires exceptional conditions, 2 is plausible during normal use, 3 is reproduced or expected frequently. Impact 1 is local inconvenience, 2 recoverable interruption, 3 loss of trust, data or required capability. Record inherent and residual scores with rationale. Residual scores ≥6 or any mandatory violation block. Run an owner challenge pass for omissions, scores, numeric or observable triggers and responses, and record the challenged items. Retain candidates below the top ten.
