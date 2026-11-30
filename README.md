# 📡 Signal Lost

A browser party game for 3–8 players. One player gets a secret word and has to get the team to guess it using only **signals**: an emoji, a color, a drawn line or a single number. But one player might secretly be the **jammer**, sending signals that lead everyone astray.

> 🚧 Work in progress: the core game is playable; the jammer role is next.

![Signal Lost: the home screen over the pixel-art dusk scene](docs/screenshot.png)

## How to play

1. Each round, one player is the **transmitter** and secretly gets a word. Everyone else sees only its category.
2. The transmitter has **5 signals** and 90 seconds. Each signal is one emoji (from a fixed palette), one color, one number, or one drawn line.
3. Everyone else types guesses. The first to solve it gets 3 points, the second 2, the rest 1. The transmitter gets 1 point for every player who solves it.
4. Everyone takes one turn transmitting. Highest score wins.

## Features

- Create a room and share a 4-letter code or an invite link
- Live lobby: see players join, leave and drop out in real time
- Survives refreshes and flaky Wi-Fi: players reclaim their seat automatically
- Host moves to another player if the host leaves
- Each player gets their own view from the server, so guessers never receive the secret word
- A drawing pad for line signals (works with mouse and touch)
- Countdowns corrected for clock differences between players
- The server holds the game state, so clients can't cheat
- Message types shared between client and server, checked end to end by TypeScript

## Tech

| Part | Stack |
| --- | --- |
| Client | React, Vite, TypeScript |
| Server | Node.js, Socket.IO, TypeScript |
| Shared | One package of event and state types used by both sides |
| Art | Pixel art generated in code (codixel), played on a canvas |
| Tooling | npm workspaces, Vitest, GitHub Actions |

```
packages/
  shared/   types and constants for socket messages
  server/   Socket.IO server and room logic (RoomManager)
  client/   React app
```

## Pixel art

The background is drawn entirely in code, not painted by hand: [`art/background.cjs`](art/background.cjs) builds the sky, clouds, mountains, lake reflections, radio tower and cabin as a seamless 48-frame loop using the [codixel](https://github.com/mankidev/codixel) pixel-art library. The client plays it from a sprite sheet on a pixelated canvas, with birds and shooting stars added on their own random schedule.

![The dusk scene](docs/background.png)

To regenerate the sprite sheet after changing the scene (needs the codixel library; set `CODIXEL` to its `core/pixel.js` if it isn't in the default place):

```bash
node art/export.cjs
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
- [x] Rounds: secret word, signal picker, guessing, timer
- [x] Scoring, reveal and results screens
- [ ] The jammer: hidden role, end-of-game vote
- [ ] Deploy (client on Vercel, server on Fly.io) and a live demo link
- [x] Animated pixel-art background
- [ ] Pixel title art, UI frames and icons
- [ ] Player avatars
- [ ] Sound, animations, mobile polish
