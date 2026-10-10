# 📡 Signal Lost

A browser party game for 3–8 players. One player gets a secret word and has to get the team to guess it using only **signals**: an emoji, a color, a drawn line or a single number. But one player might secretly be the **jammer**, sending signals that lead everyone astray.

> 🚧 Work in progress: rooms and the lobby work; rounds are next.

<!-- TODO: add a GIF of a round here once gameplay lands -->

## Features

- Create a room and share a 4-letter code or an invite link
- Live lobby: see players join, leave and drop out in real time
- Survives refreshes and flaky Wi-Fi: players reclaim their seat automatically
- Host moves to another player if the host leaves
- The server holds the game state, so clients can't cheat
- Message types shared between client and server, checked end to end by TypeScript

## Tech

| Part | Stack |
| --- | --- |
| Client | React, Vite, TypeScript |
| Server | Node.js, Socket.IO, TypeScript |
| Shared | One package of event and state types used by both sides |
| Tooling | npm workspaces, Vitest, GitHub Actions |

```
packages/
  shared/   types and constants for socket messages
  server/   Socket.IO server and room logic (RoomManager)
  client/   React app
```

## Run it locally

Requires Node 20+.

```bash
npm install
npm run dev
```

Open http://localhost:5173. To play alone, open a few tabs: each tab is a separate player.

| Command | What it does |
| --- | --- |
| `npm run dev` | Server (port 3001) and client (port 5173) with hot reload |
| `npm test` | Unit tests |
| `npm run typecheck` | Type-check every package |
| `npm run build` | Production build of the client |

## Roadmap

- [x] Rooms, lobby, reconnects, host handoff
- [ ] Rounds: secret word, signal picker, guessing, timer
- [ ] The jammer: hidden role, end-of-game vote
- [ ] Scoring and a results screen
- [ ] Deploy (client on Vercel, server on Fly.io) and a live demo link
- [ ] Sound, animations, mobile polish
