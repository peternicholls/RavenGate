# How signaling works: diagrams

For the owner, operators and developers. These diagrams explain Phase 002. If one disagrees with the [data model](../../specs/002-signaling-control-plane/data-model.md) or the [message contract](../../specs/002-signaling-control-plane/contracts/messages.md), those documents are right and the diagram needs correcting.

| Diagram | UML type | Question it answers |
|---|---|---|
| [1. The parts](#1-the-parts) | Component | What talks to what? |
| [2. One share](#2-one-share-from-start-to-finish) | Sequence | What happens, in what order, and how many places does it use? |
| [3. When the service is full](#3-when-the-service-is-full) | Activity (flow chart) | Who gets a place, and what happens to the rest? |
| [4. A person's membership](#4-a-persons-membership) | State machine | When does someone lose contact and have to join again? |
| [5. The receiver's request](#5-the-receivers-request) | State machine | What can happen to a request to join? |
| [6. The share](#6-the-share) | State machine | How long does a share last? |
| [7. Delivering a setup message](#7-delivering-a-setup-message) | Sequence | How do we know that a message arrived? |
| [8. What an operator does](#8-what-an-operator-does) | Activity (flow chart) | What should I do when the service looks busy? |

**Words used here**

- **Worker:** a PHP process that handles one request at a time.
- **Connection place:** room for one held-open request. With 8 workers, 2 are kept free, which leaves **6 places**.
- **Step back:** a browser closes its connection to the service because the two browsers are connected directly.

**Built so far:** the signaling service and its browser client. **Not built yet:** real sign-in and closing a share (Phase 003), and the file transfer itself (Phase 004). The diagrams mark these as planned.

## 1. The parts

```mermaid
flowchart LR
    S["Sender's browser"]
    R["Receiver's browser"]
    O["Operator"]

    subgraph Host["RavenGate server"]
        W["Web server"]
        A["Signaling service<br/>(PHP workers)"]
        D[("Database")]
        H["signal:health command"]
        W --> A
        A --> D
        H -->|"Reads"| D
    end

    S <-->|"Setup messages"| W
    R <-->|"Setup messages"| W
    S <==>|"Files, directly (planned, Phase 004)"| R
    O -->|"Runs"| H
```

Files never pass through the server. The health command uses no PHP worker, so it still runs when the service is full. The database holds setup messages, never file content.

## 2. One share, from start to finish

```mermaid
sequenceDiagram
    autonumber
    actor S as Sender's browser
    participant V as Signaling service
    actor R as Receiver's browser

    S->>V: Open a share
    V-->>S: Join code
    S->>V: Hold a connection open
    Note over V: 1 place in use
    S-->>R: Sender passes on the code, outside RavenGate
    R->>V: Join with the code
    R->>V: Hold a connection open
    Note over V: 2 places in use

    rect rgba(80, 140, 220, 0.12)
    Note over S,R: "Connect": one panel on screen (planned, Phase 003)
    V->>S: Someone is asking to join
    S->>V: Approve
    V->>R: Approved

    rect rgba(128, 128, 128, 0.15)
        Note over S,R: Setup messages, passed on by the service
        S->>V: Offer
        V->>R: Offer
        R->>V: Answer
        V->>S: Answer
        S->>V: Network addresses to try
        V->>R: Network addresses to try
        R->>V: Network addresses to try
        V->>S: Network addresses to try
    end

    S->>R: Direct connection opens
    Note over S,R: Both people compare a short code
    S->>V: Confirmed
    R->>V: Confirmed
    end

    S->>V: Connected directly
    R->>V: Connected directly
    Note over V: Both step back<br/>0 places in use

    S->>R: Files, directly (planned, Phase 004)
    loop Every 60 seconds
        S->>V: Check in
        R->>V: Check in
    end
    S->>V: Leave
    R->>V: Leave
```

- People should experience the blue area as **one step, like signing in with a two-factor code**: approve, wait a moment, then confirm that the short codes match. Underneath, approval and the comparison stay separate. The short code is worked out from both browsers' certificates, which are exchanged only after approval.
- The short code is not the join code, which the receiver enters at the start.
- The direct connection may open before or after both people confirm. The browsers step back only when both have happened.
- A check-in is a brief ordinary request. It uses no place.
- If the direct connection is lost for good, a browser reports it. Setup starts again from the offer, and both people confirm again. The receiver stays approved.

## 3. When the service is full

```mermaid
flowchart TD
    A(["Browser asks to hold a connection"]) --> B{"Does this person already<br/>hold one for this share?"}
    B -->|"Yes, in another tab"| C["Only one tab keeps a connection.<br/>The other uses no place."]
    B -->|"No"| D{"Is a place free?"}
    D -->|"Yes"| E["Connection held.<br/>1 place in use."]
    D -->|"No"| F["Refused (capacity)"]
    F --> G["Wait 10–15 seconds"]
    G --> D
    E --> H["Its time is up, or the browser<br/>closes it. The place is freed."]
    H --> I{"Is this browser connected<br/>directly, and have both<br/>people confirmed?"}
    I -->|"No"| D
    I -->|"Yes"| J(["Step back: no place needed"])
```

- **This is not a queue.** Whoever asks while a place is free gets it, even if someone else has waited longer.
- A stream ends after a random 25–55 seconds and reconnects at once. That is when a waiting browser can take its place.
- Someone who is waiting is still in contact, so they do not lose their membership.
- Running transfers are not affected, because those browsers have stepped back.

## 4. A person's membership

```mermaid
stateDiagram-v2
    state "Setting up" as Setup
    state "Connected directly" as Direct
    state "Ended" as Ended

    [*] --> Setup: Sender connects, or receiver joins
    Setup --> Setup: Any contact restarts the 2 minutes
    Setup --> Direct: Browser reports a direct connection, and both people have confirmed
    Direct --> Direct: Each check-in restarts the 10 minutes
    Direct --> Setup: Direct connection lost, or setup starts again
    Setup --> Ended: 2 minutes without contact
    Direct --> Ended: 10 minutes without contact
    Setup --> Ended: Leaves, or the share ends
    Direct --> Ended: Leaves, or the share ends
    Ended --> [*]
```

- When the sender's membership ends, an **approved** receiver's ends too, and they must join again. Someone still **waiting for approval** keeps their request until the sender returns.
- Losing membership does not stop a transfer that is already running directly. It does mean that a lost direct connection cannot be repaired without joining again.

## 5. The receiver's request

```mermaid
stateDiagram-v2
    state "Waiting for approval" as Pending
    state "Approved" as Approved
    state "Over" as Over

    [*] --> Pending: Joins with the code
    Pending --> Approved: Sender approves
    Pending --> Over: Sender rejects, or approves someone else
    Pending --> Over: Receiver leaves or loses contact
    Approved --> Over: Receiver leaves or loses contact
    Approved --> Over: Sender leaves or loses contact
    Over --> Pending: Joins again
```

Only one receiver can be approved at a time. "Over" stands for five separate states in the code: `rejected`, `superseded`, `left`, `timed_out` and `sender_gone`.

## 6. The share

```mermaid
stateDiagram-v2
    state "Open" as Open {
        state "Accepting joins" as Unlocked
        state "Locked" as Locked
        [*] --> Unlocked
        Unlocked --> Locked: Too many wrong codes
        Locked --> Unlocked: Sender signs in again
    }
    state "Expired" as Expired
    state "Closed (planned, Phase 003)" as Closed

    [*] --> Open: Sender creates the share
    Open --> Expired: 24 hours after it was created
    Open --> Closed: Share is closed
    Expired --> [*]
    Closed --> [*]
```

A locked share refuses new people. Those who have already joined are not affected. An expired or closed share never reopens.

## 7. Delivering a setup message

```mermaid
sequenceDiagram
    autonumber
    participant A as Sending browser
    participant V as Signaling service
    participant D as Database
    participant B as Receiving browser

    A->>V: Message, with its own identifier
    V->>D: Store the message
    V-->>A: Accepted
    opt No answer reached the sending browser
        A->>V: Same message, same identifier
        V-->>A: Already accepted. Nothing is stored twice
    end
    V->>B: Message, with its position
    B->>B: Apply it once
    B->>V: Applied everything up to this position
    opt The connection drops before that
        B->>V: Reconnect from the last position applied
        V->>B: Everything after that position
    end
```

- A message is accepted only after it has been stored.
- Messages are never delivered more than 10 minutes after they were accepted. A browser that has missed one is told to synchronise again.
- **This covers setup messages only.** Phase 004 must add the same kind of acknowledgement and checking for files.

## 8. What an operator does

```mermaid
flowchart TD
    A(["Service looks busy"]) --> U{"Does /up answer 200?"}
    U -->|"No"| X["The application is down.<br/>Check the web server and PHP,<br/>the log, then the database."]
    U -->|"Yes, but it takes over a second"| Y["Compare the real number of workers<br/>with SIGNALING_WORKERS"]
    U -->|"Yes, in under a second"| B["Run signal:health<br/>--minutes=1"]
    B --> C{"Any capacity refusals?"}
    C -->|"No"| D["Check again a minute later"]
    D --> E{"Still none?"}
    E -->|"Yes"| F(["Not overloaded, or recovered"])
    E -->|"No"| G
    C -->|"Yes"| G["Overloaded. Wait 2 minutes."]
    G --> H{"Refusals for about<br/>10 minutes, or often?"}
    H -->|"No"| B
    H -->|"Yes"| I["Add real workers, then raise<br/>the settings to match"]
    I --> B
```

The full steps are in the [runbook](../runbooks/signaling.md#4-when-the-service-is-overloaded).

## Change these diagrams

They are written in [Mermaid](https://mermaid.js.org/), as text inside this file, and GitHub draws them. When a change alters the behaviour shown here, update the diagram in the same change. Later phases should keep their diagrams beside their own documents in the same way.
