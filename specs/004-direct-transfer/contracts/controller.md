# Transfer controller integration

## Inputs and ownership

The caller owns a Phase 003 connection controller and supplies its
`VerifiedConnection` containing `channel`, `maxMessageSize` and `negotiation`.
The channel is ordered, reliable, binary and already bilaterally SAS verified.
The transfer controller owns only its channel listeners, worker, timers and
local output resources. It never creates a second connection or sends file
bytes to an HTTP endpoint. A new negotiation invalidates the previous channel.

The receiver invokes the connection controller's `acceptManifest()` only
after validating the manifest and acquiring consent and output capability.
After every file verifies, it invokes `complete()` to report the active
manifest's completion. Failures and cancellation never call complete.

## Phase 004 interface with beta extensions

```ts
interface TransferOptions {
  role: 'sender' | 'receiver';
  connection: VerifiedConnection;
  onManifestAccepted: () => Promise<void>;
  onComplete: () => Promise<void>;
  onCompletionStatus: () => Promise<boolean>;
  initialWindow?: number;
  chunkSize?: number;
}

interface TransferController {
  subscribe(listener: (state: TransferSnapshot) => void): () => void;
  send(files: File[]): Promise<void>;
  accept(): Promise<void>; // call from a user gesture to select output
  reject(): Promise<void>;
  cancel(): void;
  replaceConnection(connection: VerifiedConnection): Promise<void>;
  setRateLimit(mbps: 10 | 25 | 50 | 100 | null): void;
  downloadLog(): void;
  downloadBatch(): Promise<void>;
  retryCompletion(): Promise<void>;
  dispose(): void;
}
```

Snapshots include phase, error, capability warnings, per-file name/size/bytes/
status, rolling 30-second rate and ETA, and local diagnostics availability.
Local file names are displayed only to the participants. UI must make
cancellation and terminal errors visible. A receiver uses explicit acceptance
before creating output and sees warnings for memory-only large files.
Phase 005 adds resume restoration and user-gesture permission handling.

## Video controls and diagnostics

Rate caps use a bounded byte budget and inter-chunk delay plus window control.
The default is unlimited. Calculate ETA from bytes acknowledged during a
rolling 30-second window, with no estimate until enough samples exist. Emit
bounded local events for start, ACK summaries, pause, resume, failure and
completion. Export JSON on explicit user action. Exclude file names, content,
credentials, IP addresses, SDP, SAS and keys from diagnostic records.

Show battery pause only when the browser exposes a usable Battery Status API.
The toggle defaults off and pauses only at safe chunk boundaries. Provide a
manual resume control. Capability failures hide the toggle or explain support.
These v1 controls follow FR-UX-006..011 and NFR-PERF-003..004.

The installed controller accepts an initial window of 4–256 chunks and a logical chunk size of 64 KiB–4 MiB. The site uses 32 and 1 MiB. The in-flight byte budget, browser backpressure and selected rate can reduce outstanding messages. A preset rate also shortens the send window and paces chunk sends. See [window tests](../../../frontend/tests/transfer/window.spec.ts). The [recovery interface](../../../frontend/src/lib/transfer/types.ts) adds identity and current approval binding.
