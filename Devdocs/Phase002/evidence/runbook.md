# Runbook trials

**The owner's trial (T090, SC-009) has not been done.** These are earlier trials by AI agents, made on 2026-12-23 to find faults in the [runbook](../../runbooks/signaling.md). They do not replace the owner's trial.

| Trial | What was done | Result |
|---|---|---|
| 1. First version | One agent planned capacity. Another ran the practice overload. | Capacity: not usable. Overload: recognised, but only partly recovered. Eight problems, and the runbook was rewritten. |
| 2. Rewritten version | The same two exercises, with new agents | Capacity: every calculation correct. Overload: recognised, and recovery confirmed. The recovery check gave a false all-clear in a long overload, so it was replaced. |
| 3. Practice with the new recovery check | Run by the agent that wrote the runbook | Passed. Refusals rose to 380 in a minute during the overload and were at none in two readings, a minute apart, after it. `/up` answered in about 0.007 s throughout. |
| 4. Reading check | A new agent answered ten questions from the text alone. It ran nothing. | Recognising an overload: works. Capacity and recovery: usable once corrected. Five faults and one gap, all since corrected. |

The corrections after trial 4 were checked against the code, but no new reader has tried them.

## Not tried

- Adding workers, correcting a wrong worker setting, restarting PHP during an overload, and recovering when `/up` fails. The practice covers only an overload that ends by itself.
- Any number of workers other than 8, and any production host.
