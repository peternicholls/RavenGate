# Release and handover contract

## Evidence

Record the exact source revision, artifact digest, target environment, browser versions, test outcomes and unresolved issues. Cover security and cryptography review, direct-only operation, accessibility, transfer integrity, recovery, performance, privacy and operating procedures. A passing local test does not establish host qualification.

## Operations

Document the installation and migration sequence, health probes, worker budgeting, cleanup, rollback and restoration. Rehearse rollback with synthetic data. Record on-call owner, escalation, response to a failed identity service and a blocked peer path. Test alert delivery on the selected monitoring platform before launch.

## Objectives

Measure signaling availability as successful eligible probes over all scheduled probes. Measure transfer success as receiver-reported completed manifests over started manifests, with separate failure and abandonment counts. Do not infer completion from silence. The owner sets windows and thresholds based on target-host measurements and privacy rules. No filename, code, address, token or key belongs in telemetry.

## Open decisions

- Self-hosted DERP documentation may describe user-controlled infrastructure only. RavenGate cannot configure or operate it. Keep the mandatory disclosure unchanged unless formally reviewed.
- Companion agent and multi-party transfer remain deferred. Either requires separate threat and trust design.
- iOS limits need empirical testing; retain best-effort warnings until measured.
- Ordered reliable data channels remain the v1/v1.5 contract. Reconsider only after representative lossy network measurements.
- ECDH exchange occurs over the established channel after SAS; document its assigned frame codes and compatibility behaviour before implementation.
- Record each disposition with owner, date and supporting evidence.
