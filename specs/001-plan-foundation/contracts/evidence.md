# Evidence and handover contract

The interface is the review package. Sprint 1 introduces no public service or transfer protocol.

1. Publish Devdocs/Sprint01/manifest.md with baseline revision, dated inventory, content digests, section links and accountable roles. Resolve each record using [data-model.md](../data-model.md). Keep reviews.md outside the digest set.
2. For every run, save a sanitised summary under evidence/ with environment, expected result, observed counts, exceptions and disposition. Use synthetic IDs. Exclude raw SDP, IPs, tokens, keys, message bodies, file content and personal claims from reports, logs and CI artifacts.
3. For transport comparison use the Appendix B.1 fields `type, version, msg_id, timestamp, share_id, payload`. Compare decoded events independently of carrier framing. Specify future tests for 8192/8193 UTF-8 bytes, 512/513 serialized ICE bytes and 20/21 candidates under the total cap. Oversize yields 413. Unsupported versions and unauthorised shares never deliver. A cursor is transport metadata. For lifecycle evidence, only a validated approved-receiver whole-manifest completion attestation may trigger closure; never claim that the server independently verified file content.
4. Each Phase 002 backlog row needs S2-D1–5 or S3-D1–5 ID, parent requirement, owner, dependency, test input, observable outcome, estimate and readiness. Include a synthetic principal boundary until Sprint 4 OIDC. No anonymous production access.
5. The default outcome is RECORD, ADVISE and MOVE FORWARD, as set out in protocol.md section 6 (owner amendment, 2026-12-22). READY requires complete S1-D1–6 evidence, reviewed roadmap and boundaries, no unresolved blocking dependency, all ten rows ready, and the owner records engineering/product/security acceptance plus capacity and sequencing against the same manifest. A rejection, stale digest or missing responsibility-area decision returns HOLD and ADVISE. READY authorises a handover only.

## Binding decision procedure

Apply these conditions to rule 5. Distinguish a completed review returning HOLD from an accepted phase. A missing or failed item below remains blocking regardless of owner decision.

| Gate | Required record |
|---|---|
| G1–2 | Pinned inputs and recorded maintainer adoption resolving C01 and C02. An edited review copy alone is insufficient. |
| G3 | Two-pass clause review by the owner and clean trace validation, with all contradictions resolved. |
| G4–5 | Twelve ADRs and H1, B1, U1, F1–4 evidence. Each required threshold must pass. Missing inputs, unsupported mandatory capabilities, inconclusive or failed required cases block. Safari best-effort observations and unsupported optional sizes require documented limitations and a safe path. |
| G6 | Threat and control coverage, reviewed privacy lifecycle, ranked register and no blocking residual exposure. |
| G7 | Reproducible clean build, negative pipeline, artifact validation and rollback rehearsal. |
| G8–9 | Owner capacity record, complete roadmap, version decisions, VG-1–5 and checklist applicability. |
| G10 | All ten rows ready, including schema and migration rehearsal plan, principal interface and transition, replacement and fallback, error taxonomy, configuration, observability, worker runbook and browser integration contract. |
| G11–12 | Frozen evidence inventory and the owner decision required by rule 5. |

Record every carry-forward with ID, decision, consequence, owner, deadline, next gate and evidence. Only later implementation details without impacts on these gates can carry, such as choosing between qualifying issuers before S4. The owner records the engineering, security and product considerations in one decision. No waiver of mandatory constraints.

## Revision identity

Freeze the candidate source revision plus every file in the owner-reviewed set, including uncommitted material. Record path, byte count and lowercase SHA-256 of exact bytes, one tab-separated UTF-8 line per file with LF ending, sorted by repository-relative path in byte order. Reject duplicate paths, links outside the repository, tabs and line breaks in paths. Exclude manifest.md and reviews.md from their own input list. Include the input revision and inventory in manifest.md. The SHA-256 of that file identifies the package. The owner decision includes that identity, responsibility, date and decision. Keep a dated decision history. A hold supersedes earlier acceptance. Recompute inventory and manifest before deciding. Any changed input or manifest requires a new freeze and new owner decision. Record unresolved responsibilities as open.

## Project checklist

At Sprint 1 review classify CHK001–064 individually as applicable now, scheduled with phase and owner, or excluded with reviewed rationale. Keep the separate feature quality checklist scoped to wording. For VG-5 require all applicable v1 checks including CHK063–064 and omit CHK019–025 only for v1. Recheck all applicable controls at S13 including encryption. Never mark future runtime checks passed on the basis of a plan.
