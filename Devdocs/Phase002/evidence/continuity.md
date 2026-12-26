# A 15-minute exchange with interruptions

Task T093, for SC-002. Run on 2026-12-23 with `scripts/acceptance-local.sh soak`, using two real pages in Chrome 159.

| Sender of the messages | Sent | Applied | Missed | Applied twice | In order |
|---|---|---|---|---|---|
| Ann | 182 | 182 | **0** | **0** | Yes |
| Bob | 182 | 182 | **0** | **0** | Yes |

No page reported an error. The run included 75 interruptions, 15 of each kind:

- network lost for 3 seconds
- stream cut and reopened
- answers to sent messages lost, so that the page had to send them again
- streams blocked for 6 seconds, which forces polling
- page refreshed

**How it counts:** "sent" means accepted by the service. The page lists every message each time it is applied, so a second application would show.

**Stepping back** is covered by other checks, not by this exchange:

| Check | Result |
|---|---|
| Application and database stopped for 5 minutes while two people had stepped back (`check-signaling-restart.py`) | Both kept their places. A lost connection reported afterwards started one new attempt. (SC-011) |
| The browser client gets no answer for 5 minutes (`direct.spec`) | It keeps running, and does not leave or report an error (SC-011) |
| A direct connection is lost: reported by one person, by both together, or found after a reload (`SteppingBackRaceTest`, `continuity.spec` in Chrome and Firefox) | Exactly one new attempt each time (SC-012) |

Direct connections are simulated, because Phase 004 makes real ones.

**Limits:** before each refresh, the test waits for messages already sent to arrive. A refresh starts a new connection setup, and undelivered messages from the old one are meant to be dropped. Firefox runs the same kinds of interruption in shorter tests, not for 15 minutes.

This was run again on 2026-12-23, after the client was corrected in response to the [independent review](../independent-review.md), and gave the same result. The server code is that of git tree `5bda03ead69644c32fce03f8879fc87dc573f286`. The client is the corrected one. A further change on 2026-12-26, to what happens when an offer fails during a change of tab, was made after this run.
