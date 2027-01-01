# Architecture

Signal Lost is a real-time party game: a handful of browsers talk to one server that owns the whole game.
This document explains how the pieces fit together and why they are built the way they are.

## Overview

```mermaid
flowchart LR
  subgraph Browser["Browser (one per player)"]
    UI["React screens<br/>Home · Lobby · Round · Vote · Results"]
    BD["Canvas backdrop<br/>sprite-sheet loop + birds/stars"]
    SK["socket.io-client"]
    UI --> SK
  end

  subgraph Server["Node.js server (single process)"]
    HTTP["HTTP<br/>/health · static client"]
    SIO["Socket.IO layer (app.ts)<br/>rate limit · schema checks · per-player broadcast"]
    RM["RoomManager (rooms.ts)<br/>all game state and rules"]
    SIO --> RM
  end

  SH[("@signal-lost/shared<br/>constants · zod schemas · types")]
  SK <-- "WebSocket" --> SIO
  Browser -. "GET / (built client)" .-> HTTP
  SH -. imported by .-> UI
  SH -. imported by .-> SIO
  SH -. imported by .-> RM
```

| Package           | Responsibility                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/shared` | The protocol: game constants, zod schemas for every client message, and the types derived from them. Both sides import it, so the client and server cannot disagree about a message. |
| `packages/server` | `rooms.ts` holds every rule of the game as plain, synchronous code with no I/O. `app.ts` wraps it in HTTP and Socket.IO. `index.ts` only reads the environment and starts listening. |
| `packages/client` | React screens that render whatever view the server sends. The client holds no game state of its own beyond its session token.                                                        |
| `art/`            | Code that generates the pixel art (background loop, animated title) and exports it as sprite sheets.                                                                                 |

## The server is the only source of truth

Clients send _intents_ (`guess`, `sendSignal`, `jam`, `vote`, …) and get back an acknowledgement.
The server applies the rules, then pushes a fresh view to every player. Clients never compute scores, timers
or phase changes, so a modified client can't cheat, and a reconnecting client just needs the latest view.

```mermaid
sequenceDiagram
  participant T as Transmitter
  participant S as Server
  participant G as Guesser
  participant J as Jammer

  T->>S: sendSignal(emoji)
  S-->>T: ack { ok: true }
  S->>T: view (word, signals marked real/fake)
  S->>G: view (no word, no marks)
  S->>J: view (no word, no marks, canJam)
  J->>S: jam(number)
  S->>T: view: 2 signals, 1 marked fake
  S->>G: view: 2 signals, indistinguishable
  G->>S: guess("Penguins")
  S-->>G: ack { correct: true }
  Note over S: every connected guesser solved → reveal
  S->>T: view (reveal: word + fake marked for all)
  S->>G: view (reveal: word + fake marked for all)
```

### Per-player views

The server never broadcasts one shared state. `RoomManager.view(code, viewerId)` builds a view for each player,
and the socket layer sends each one only to that player's private channel. Secrets are removed _before_
serialization, not hidden in the UI:

| Secret                     | Who receives it                                               |
| -------------------------- | ------------------------------------------------------------- |
| The secret word            | The transmitter, then everyone once the round ends            |
| Which signals are fake     | The transmitter, then everyone once the round ends            |
| Who the jammer is          | Only the jammer, then everyone on the results screen          |
| Whom each player voted for | Nobody during the vote (only _who has_ voted), then the tally |
| Session tokens             | Only their owner                                              |

Even the signal counter is computed per viewer: guessers see fake signals counted as used, so a jam can't be
spotted by watching the number of signals left. The integration tests check the **raw socket payloads** for
leaks, and the fuzz tests check the same rules after every random action.

## Game phases

```mermaid
stateDiagram-v2
  [*] --> lobby
  lobby --> round: host starts (≥ 3 connected)
  round --> reveal: timer ends · every connected guesser solved · transmitter left
  reveal --> round: next transmitter
  reveal --> vote: everyone has transmitted
  vote --> results: timer ends · everyone voted
  vote --> results: jammer left
  round --> results: fewer than 2 players left
  results --> lobby: host returns to lobby
```

Timers live on the server (`setTimeout` per room). Views carry absolute `endsAt` timestamps plus the server's
`now`; the client computes its clock offset from each view, so countdowns are right even when a player's clock
is wrong.

## Connections, seats and hosts

A **seat** (a player in a room) is separate from a **connection**. Creating or joining a room returns a session
`{ code, playerId, token }` that the client keeps in `sessionStorage`. If the connection drops, the seat stays,
marked _away_; the client reclaims it with `rejoin` and the token. Host moves to the longest-seated connected
player when the host leaves or drops. A room nobody is connected to is deleted after 60 seconds.

## Trust boundary

Everything from a socket is untrusted. Each event passes through, in order:

1. **Size cap:** Socket.IO rejects messages over 32 KB and closes the connection.
2. **Rate limit:** a token bucket per connection (15 events/s, bursts of 30). Excess events are dropped, with an
   explanation if the event asked for an answer.
3. **Schema check:** the payload must match its zod schema in `shared/schemas.ts`. Signals are also normalized
   (extra fields dropped, drawing points rounded).
4. **Game rules:** `RoomManager` checks the action is allowed (right phase, right player, not already done) and
   throws a `GameError` with a message that is safe to show. Any other error is logged and hidden from the client.

## Testing strategy

| Layer         | Tool                                            | What it proves                                                                                                                                                                                                                                                             |
| ------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Game rules    | Vitest (`rooms.test.ts`, `game.test.ts`)        | Every rule and edge case of rooms, rounds, scoring, the jammer and the vote, with fake timers.                                                                                                                                                                             |
| Invariants    | fast-check (`fuzz.test.ts`)                     | 300 random games of up to 250 actions each (joins, drops, jams, votes, timer jumps). After every action: no crash, one host, no leaked word or jammer, consistent scores. Arbitrary values thrown at the signal parser never escape as anything but a player-facing error. |
| Socket layer  | Vitest + real Socket.IO clients (`app.test.ts`) | Schema rejection, per-player payloads, rejoin and token checks, a whole game over the wire, rate limiting, oversized messages, static serving.                                                                                                                             |
| Whole product | Playwright (`e2e/`)                             | Four real browsers play a full game: transmitting with emoji and numbers, jamming, guessing, the reveal, the vote and the results. Also refreshes, bad codes and host handoff.                                                                                             |

CI runs lint, formatting, type checks, all tests with coverage thresholds (90% lines and functions, currently
about 98%), the Playwright suite and a Docker build on every push.

## Production

`npm run build` builds the client with Vite and bundles the server with esbuild. In production one process
serves both the game and the client: hashed assets are cached for a year, `index.html` is never cached, and
unknown paths fall back to the app so invite links work. On `SIGTERM` the server reports 503 on `/health`, closes
every connection and exits, with a 10-second safety timeout. Logs are JSON lines (pino).

The multi-stage `Dockerfile` installs only the server's production dependencies in the final image, runs as the
unprivileged `node` user, and has a health check.

## Known limits

- **One process holds all rooms in memory.** A restart ends games in progress, and it can't scale past one
  machine. Scaling out would need sticky sessions plus shared room state (for example the Socket.IO Redis adapter
  with rooms stored in Redis).
- **No accounts.** Seats are protected by random tokens, which is enough for a party game but not for anything
  persistent.
