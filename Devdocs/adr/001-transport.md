# ADR 001 — SSE and long-poll transport profile

Status: **Proposed for Phase 002; local H1 passes, shared-host qualification pending.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/evidence/H1.md`.

## Decision

Keep SSE as primary and long-poll as fallback with the same event IDs/payload semantics, authorization boundary and explicit cursor-resync behavior. Close SSE streams at a randomized 25–55 seconds. Reconnect from the last applied event ID; switch to long-poll on stream replacement/failure. Do not use sender timestamps to order events.

## H1 result

On the synthetic Docker PHP-FPM profile (PHP 8.6.1, `W=8`, request execution cap 60s), one-stream and six-stream/three-share cases passed for both carriers. Ordinary and event p95 were below 1s/2s, with no sequence gaps, duplicate deliveries or ordinary-probe errors. The six-stream profile used all eight workers at peak while six SSE or poll streams were held; two slots were nominally reserved. A deliberate eight-stream overload caused expected latency/timeouts, then ordinary probes recovered after streams released.

The tested `W`, `R=2` and `S=3` values are fixture assumptions, not production capacity commitments. This result does not establish shared-host availability, proxy behavior or database-backed application semantics.

## Consequences and next validation

Use identical decoded event contracts in SSE and long-poll. Keep cursor expiry explicit, replacement observable, and replay/idempotency scope share+actor+message. Before Phase 002 production readiness, repeat H1 on the selected authorized shared-host profile and confirm actual worker pool, proxy buffering/timeouts, DB/migration rights and ordinary-request reserve. If host limits fail, revise share capacity or fallback deployment; do not infer capacity from Docker.

## Implementation note — 2026-12-26

Phase 002 built both transports with 25–55 second streams, and measured them on the local Docker profile ([capacity](../Phase002/evidence/capacity.md)). Shared-host qualification is still pending. This note does not change the status above.
