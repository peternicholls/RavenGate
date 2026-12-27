# Output checkpoint experiment

These probes use synthetic bytes in a disposable Chromium origin-private
file system (OPFS) and IndexedDB. The API shares the FileSystemFileHandle
interface with user-selected outputs, but the experiment does not exercise a
native file picker or a user-granted permission. No personal files are read.

```sh
node experiments/feasibility/f3-checkpoint/probe.mjs
node experiments/feasibility/f3-checkpoint/crashes.mjs
node experiments/feasibility/f3-checkpoint/locked.mjs
```

[Checkpoint results](results-2026-12-26.json) show 16 successive 4 MiB
writes. Before close the last write was absent from the file. After close
it was visible, and metadata containing the handle survived a reload.
Aborting the next write left the prior size unchanged. Rehashing a changed
chunk detected the modification. The measured close-and-checkpoint times
increased from 16 ms to 104 ms across the 64 MiB output. These values are
exploratory and do not establish multi-GiB performance.

[Crash results](crashes-2026-12-26.json) close the document at three boundaries.
Before close, only the first chunk survived. After close and before metadata
commit, two chunks existed but only one was advertised. After checkpoint,
both were validated. Removing the output yielded `NotFoundError` on write
and no validated ranges. [Lock results](locked-2026-12-26.json) show that
a concurrent exclusive sync access handle prevented createWritable with
`NoModificationAllowedError`, and writing worked after release.

This demonstrates ordering on OPFS in Chrome 159. It does not establish
native output permission revocation, power-loss durability, cross-browser
semantics, disk exhaustion or user-selected file recovery. Test those
before making the Phase 005 acceptance claim. The File System Standard
describes close as the point where staged changes replace the file.
