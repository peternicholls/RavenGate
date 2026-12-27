# Native folder trial

On 26 December 2026, the isolated Linux Chromium trial passed using the pinned
Playwright image in [the runner](../../scripts/beta-cross-browser.sh).

Run it with the local beta already running.

~~~sh
BETA_SEAT_OFFSET=88 scripts/beta-cross-browser.sh --native-folder
~~~

The runner uses only synthetic seats 88 and 89 and a disposable container. It
opens the actual Chromium directory chooser in Xvfb, selects an empty test
directory containing a sentinel file, and clicks the browser's visible write
permission prompt. The X11 helper drives that display only. No browser API is
replaced. The test adds a second sentinel inside the new transfer folder after
the first 16 MiB checkpoint, refreshes the recipient, compares the fresh codes,
and resumes in the original folder.

The [test](../../frontend/beta/native-folder.spec.ts) passed in 38.7 seconds.
The 34 MiB + 107 byte synthetic file matched an independent Node SHA-256
calculation. Both sentinels were unchanged, the incomplete marker disappeared,
and exactly one RavenGate folder remained. The container and test files were
removed when the trial ended.

This verifies the Linux Chromium path on a local filesystem. Physical macOS
and Windows dialogs, device permissions, synced drives, power loss and transfers
across separate customer networks still need their own trials.
