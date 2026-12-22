# ADR 009 — Browser capability and release matrix (working)

Status: **Current-stage observations recorded; full v1 matrix pending.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/evidence/B1.md`, `F3.md`, setup record.

| Browser/profile | B1 same-host ICE-only | F3 local metadata/storage | Current disposition |
|---|---|---|---|
| Chrome 159 | Chrome–Safari same-host pair succeeded 3/3, 340–568 ms; host/srflx only. | Chromium 159 probe: secure context, IndexedDB, picker API exposed; synthetic metadata survived reload. No user-output handle was exercised. | Local feasibility only; does not establish physical LAN/consumer-network cells or durable file recovery. |
| Safari 27.3.1 | Chrome–Safari same-host pair succeeded 3/3, 245–515 ms; host/srflx only. | Not measured. | Current B1 pair only; no recovery claim. |
| Edge | Installed, version and pair not measured. | Not measured. | Open. |
| Firefox | Not installed. | Not measured. | Open; do not claim support evidence. |

## Release decision

These samples do not replace the original latest-two production browser matrix, physical LAN/consumer-network cells, blocked-path safe stops, durable recovery evidence or v1 release checks. Continue to use PRD browser tiers as policy; mark implementation claims pending until the applicable matrix passes. This record is a scoped Sprint 1 capability inventory, not a release approval.
