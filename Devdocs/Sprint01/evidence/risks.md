# Sprint 1 risk scoring and owner challenge

Task: T030 · Sprint 1 Phase 4 (US2)  
Owner: Project owner · Date: 2026-12-22  
Register: `Devdocs/Sprint01/risks.csv`

## Method

Scored the full current candidate list using the Sprint 1 scale: likelihood 1–3 × impact 1–3; retained all candidates and selected the ten highest inherent scores, breaking ties by impact then risk ID. For each, recorded a trigger, owner, mitigation, contingency, due gate/date, residual score and affected gate. The proposed due date is 2027-02-05, the current 30-focused-working-day single-owner Phase001 estimate; move it if owner capacity changes.

## Owner challenge pass

Checked every inventoried threat/control and unresolved study/ADR against the risk rows; challenged whether each trigger is observable, each mitigation has a contingency, and each remaining residual is assigned to an actual gate. The F2 hold is explicit: it does not stop unrelated development, but it holds frame-size acceptance for the affected browser pair and any release claim that depends on it. The local H1 pass is not converted into shared-host qualification. The 100 GiB projection is not described as a 100 GiB test. No additional current risk candidate was identified in this owner pass.

## Open disposition

The top-ten list includes open host, F2, streaming-hash assurance, resume, database, issuer, abuse and privacy risks. Residual scores at or above 6 hold the specific production/release gate shown in the CSV. Local development may continue where the gate’s missing evidence is not a dependency. Production data remains uncollected until the deferred privacy policy is reopened and decided.
