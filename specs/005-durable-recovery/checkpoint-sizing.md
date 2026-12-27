# Checkpoint sizing

File System Access implementations may copy the existing file when a writable
stream opens with `keepExistingData`. Frequent checkpoints can therefore
repeat a large amount of disk I/O.

The first automatic checkpoint closes after 16 MiB. Later checkpoints target
one sixteenth of the file size, rounded up to a MiB and capped at 65,536
chunks. The receiver retains at most that many pending chunk digests for one
open writer. After the stream closes, metadata is written in transactions of
256 chunks. A crash during those transactions advertises only the ranges
whose metadata reached IndexedDB. An explicit checkpoint on interruption or
completion can close the stream sooner.

For sequential, uninterrupted writes, the deterministic
[tests](../../frontend/tests/transfer/storage.spec.ts) model the following
number of closes, including the final short batch. Each close can require a
subsequent reopen if more data remains.

| File | Chunk size | Automatic closes |
|---|---|---|
| 1 GiB | 1 MiB | 17 |
| 100 GiB | 1 MiB | 17 |
| 1 TiB | 1 MiB | 17 |
| 64 GiB | 64 KiB | 17 |

The tradeoff is a larger possible retransmission after a crash. The last open
batch may need to be sent again, and a partially committed metadata batch may
need additional ranges. For a 1 TiB file with 1 MiB chunks the later target is
64 GiB. Real disk cost and power-loss behavior depend on the browser and
filesystem. These counts are a model, not measured transfer times.
