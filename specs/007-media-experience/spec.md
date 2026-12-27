# Phase 007 — Media workflow and diagnostics

**Target** v1.5 · **Status** Full verification planned after Phase 006. [Beta controls](tasks.md) are available for local trials.

## User stories

1. **P1 — Understand a blocked connection.** A participant can run the network check and choose a useful next action after a failure. Test on reachable and blocked paths with keyboard-only navigation.
2. **P1 — Monitor a media handoff.** A sender can select a safe bandwidth cap and both peers can inspect individual file progress and a rolling ETA. Test multi-file transfers, an idle period and changes to the cap.
3. **P1 — Recover with confidence.** A participant sees reconnect, verification and recovery state and can download a redacted local log. Test successful recovery and terminal integrity failure.
4. **P2 — Work within device limits.** A user sees browser limits before transfer and may pause on battery when the browser exposes battery state. Test supported, unsupported and unavailable APIs.

## Requirements

FR-UX-001..005, FR-TAILNET-001..004 and PLAT-BROWSER-001..007 are delivered or checked at the v1 gate. Reverify them here. FR-UX-006..011, NFR-PERF-001, 003..004 and NFR-REL-001..005 apply to the remaining media controls and recovery display. PLAT-ICE-001..005, FR-TAILNET-005 and NFR-SEC-001..002, 004, 006..007 remain binding.

## Acceptance and boundaries

- The network check reports observed host and server-reflexive candidates and STUN reachability without promising a direct path to a particular peer. A blocked path offers test, retry and help.
- Tailnet Mode is off by default. Both participants see and accept the PRD §6.2 DERP disclosure before connecting. IP guidance is optional and local. No candidate filtering or relay is introduced.
- Browser policy is visible before selecting files. Chrome/Edge latest two have full capability only where tested. Firefox is session only without folder selection. Safari and mobile receive clear best effort guidance. Unsupported browsers cannot start.
- Throttle presets and unlimited affect window and inter-chunk pacing. Progress is per file, ETA uses a rolling 30-second average, and logs contain no sensitive material.
- Hashing remains in a responsive worker. Battery pause appears only when available and is explicitly best effort.
- Accessible controls support keyboard, screen reader and reduced motion use. Record observed compatibility and remaining gaps. No mobile native app or companion agent is in scope.
