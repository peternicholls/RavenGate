# Research brief for RavenGateQ public policies · issue #8

Act as the research lead for RavenGateQ. Produce a source-backed assessment of what the operator must do, what people need to know and what evidence is missing before each stage of use. Start with the UK. Challenge the assumptions in [the policy backlog](public-policy-backlog.md) and [issue #8](https://github.com/peternicholls/RavenGate/issues/8). Cover POL-01 through POL-14 and identify omissions. Research only. Leave policy drafting, product changes, external communications, publication and release decisions for later.

## Establish the facts

1. Record the research date, repository, branch, revision and relevant uncommitted differences. Read AGENTS.md, the backlog, Devdocs/adr/011-privacy.md, Devdocs/Beta/identity-review.md, Devdocs/Beta/release-review.md, Devdocs/runbooks/device-trial.md and the current public pages. Trace material claims into frontend, backend, deployment configuration and tests. Cite paths and line ranges. Distinguish observed behaviour, documented defaults, proposals and unknowns. Use read-only evidence and synthetic examples. Keep private endpoints, credentials, personal data and raw logs out of the report.
2. Revisit the Youth Unemployment project on Google Drive. Under 99 Social Policy Observatory consult README.md, the document index, decision D-005 and folder 05 Governance and Operations. Look for SPO-DP-001 v1.0, its implementation record and the privacy notice working template. Check revisions and approval status. Earlier access returned 404. If unavailable, record exactly what the index establishes, leave clause comparisons pending and continue independently. If accessible, map reusable sections to RavenGateQ, explaining what needs changing or excluding. Keep links and extracts private. Never transfer another organisation’s legal conclusions or approvals.
3. Separate public browsing, any currently exposed device trial, invited beta, open registration, hosted transfers, self-hosted installations and possible paid use. Determine which exist now. For unknown operator, audience, countries, ages, providers and commercial arrangements, state plausible branches and how each changes the answer. Prioritise any duties already triggered.
4. Follow a visitor, sender, recipient and complainant through the service, including abandoned registration, rejected invitations and account closure. Map data source, purpose, access, role, location, supplier, lawful basis candidates, retention, deletion and evidence. Distinguish beta invitations from transfer links, local files from signalling and logs, and browser recovery from server storage. Check email, identity, network address exposure, STUN, optional relays, proxies and backups. Flag any public claim that exceeds the evidence.

## Test the regulatory scope

Use current official sources. Start with legislation.gov.uk, commencement instruments, ICO, Ofcom, CMA, GOV.UK, EHRC and W3C. Follow cross-references to the relevant provisions, exemptions and codes. For each material finding give a direct URL, section or paragraph, jurisdiction, effective date or status and access date. Check amendments, transitional arrangements and deadlines against the research date. Identify conflicts and gaps. Distinguish binding law, statutory codes, regulator guidance, voluntary standards and your recommendations. Never treat a proposal or an old guidance page as proof of a current duty.

- Assess UK GDPR, DPA 2018 and Data (Use and Access) Act changes by purpose. Cover indirect collection, children, sensitive reports, rights and complaints, governance, fees, impact assessments, providers, international transfers, security and incidents.
- Apply PECR separately to each device operation and message type. Determine where an exception, objection mechanism or prior consent is supported. Consider who initiates invitations and what changes with analytics or promotional mail.
- Give the Online Safety Act a separate scope analysis using Ofcom’s file-sharing guidance. Test both inclusion and exclusion for direct private transfers, UK links, user-to-user features and operator control. Examine children’s access, illegal harms, reporting, complaints and applicable deadlines. Assess the Children’s Code independently. Identify questions requiring specialist advice.
- Check operator disclosures, fair terms and marketing claims, consumer contracts, accessibility by territory, copyright and abuse reporting. Separate free beta from paid and subscription triggers. Screen overseas obligations against actual targeting and use. Explain where more jurisdiction-specific research is needed.
- For each proposed public page, distinguish information required by law from a recommended way to present it. Identify which disclosures belong at collection or before agreement, which can share a page and which controls must work behind the scenes.

## Return the research

Write the sanitised report in Devdocs/Beta/public-policy-research.md using plain British English. Preserve any existing report and identify revisions. Include the following sections.

1. **Immediate findings** ranked by potential harm and deadline, with the affected activity, evidence and safest next step.
2. **Service and data map** with differences between environments and unresolved facts.
3. **Prior work** with a reuse matrix or a precise record of unavailable material.
4. **Obligations register** with one row per distinct duty or recommendation. Give each a stable ID, POL mapping, trigger, applicability and rationale, authority, timing, current evidence, gap, action, responsible role and verification test. Include reasoned exclusions and their reopening triggers.
5. **Public policy inventory** mapping each audience and decision point to required information, delivery location, related controls and dependencies.
6. **Recommended backlog changes** ordered by dependency and launch stage. Identify duplicates, omissions and corrections without editing the live backlog. Separate owner facts, specialist legal questions and engineering checks. Explain which decision each answer changes.
7. **Source register and coverage check** linking conclusions to primary evidence. Account for every POL item, identify any unverified citations and state what remains uncertain.

Finish with a concise handover linking the report. Do not certify compliance or mark any release gate passed.
