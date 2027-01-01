import { createServer } from "node:http";
import { Server } from "socket.io";
import {
  CreateRoomSchema,
  GuessSchema,
  JoinRoomSchema,
  PlayerIdSchema,
  SessionSchema,
  type ClientToServerEvents,
  type Result,
  type ServerToClientEvents,
} from "@signal-lost/shared";
import type { z } from "zod";
import { log } from "./log.js";
import { TokenBucket } from "./rateLimit.js";
import { GameError, RoomManager } from "./rooms.js";
import { clientHandler } from "./static.js";

interface SocketData {
  code?: string;
  playerId?: string;
}

const PORT = Number(process.env.PORT ?? 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";

/** Per-connection limit on socket events: short bursts are fine, sustained spam is dropped. */
const EVENTS_PER_SECOND = 15;
const EVENT_BURST = 30;
/** No legitimate message comes close to this (the biggest is a 256-point drawing). */
const MAX_MESSAGE_BYTES = 32_000;

const client = clientHandler();
let shuttingDown = false;

const httpServer = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(shuttingDown ? 503 : 200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: !shuttingDown, rooms: rooms.roomCount, players: io.engine.clientsCount }));
    return;
  }
  if (client) {
    client.handle(req, res, () => {
      res.writeHead(404).end();
    });
    return;
  }
  res.writeHead(404).end();
});

const io = new Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>(httpServer, {
  // Only needed when the client is served from a different origin (the Vite dev server).
  cors: { origin: CLIENT_ORIGIN },
  maxHttpBufferSize: MAX_MESSAGE_BYTES,
});

const playerChannel = (playerId: string) => `player:${playerId}`;

/** Send every player in the room their own view (only the transmitter sees the word). */
function broadcast(code: string): void {
  for (const playerId of rooms.playerIds(code)) {
    io.to(playerChannel(playerId)).emit("room", rooms.view(code, playerId));
  }
}

/** Optional overrides (used by the end-to-end tests to keep games short). */
const ms = (name: string) => (process.env[name] ? Number(process.env[name]) : undefined);

const rooms = new RoomManager({
  roundMs: ms("ROUND_MS"),
  revealMs: ms("REVEAL_MS"),
  voteMs: ms("VOTE_MS"),
  onRoomChanged: broadcast,
  onRoomDeleted: (code) => log.info({ room: code }, "room deleted"),
});

/** Turn thrown GameErrors into { ok: false } replies; anything else is a bug. */
function attempt<T extends object>(fn: () => T | void): Result<T> {
  try {
    return { ok: true, ...(fn() ?? ({} as T)) };
  } catch (err) {
    if (err instanceof GameError) return { ok: false, error: err.message };
    log.error({ err }, "unexpected error while handling an event");
    return { ok: false, error: "Something went wrong on the server." };
  }
}

/** Reject payloads with the wrong shape before they reach the game logic. */
function check<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const res = schema.safeParse(value);
  if (!res.success) throw new GameError("That request didn't look right.");
  return res.data;
}

function reply(ack: unknown, res: Result<object>): void {
  if (typeof ack === "function") ack(res);
}

io.on("connection", (socket) => {
  const bucket = new TokenBucket(EVENTS_PER_SECOND, EVENT_BURST);
  socket.use((packet, next) => {
    if (bucket.take()) return next();
    // Drop the event; if it expects an answer, say why.
    const ack = packet[packet.length - 1];
    if (typeof ack === "function") ack({ ok: false, error: "Slow down a little." });
    log.warn({ socket: socket.id, event: packet[0] }, "rate limited");
  });
  const unseat = () => {
    const { code, playerId } = socket.data;
    if (!code || !playerId) return;
    socket.leave(playerChannel(playerId));
    socket.data = {};
    rooms.leave(code, playerId);
  };

  const seat = <T extends { session: { code: string; playerId: string } }>(joined: T): T => {
    socket.join(playerChannel(joined.session.playerId));
    socket.data = { code: joined.session.code, playerId: joined.session.playerId };
    return joined;
  };

  /** Run an action as the player seated on this socket. */
  const asPlayer = <T extends object>(fn: (code: string, playerId: string) => T | void) =>
    attempt<T>(() => {
      const { code, playerId } = socket.data;
      if (!code || !playerId) throw new GameError("You're not in a room.");
      return fn(code, playerId);
    });

  socket.on("createRoom", (payload, ack) => {
    unseat();
    const res = attempt(() => seat(rooms.create(check(CreateRoomSchema, payload).name)));
    if (res.ok) log.info({ room: res.session.code }, "room created");
    reply(ack, res);
  });

  socket.on("joinRoom", (payload, ack) => {
    unseat();
    reply(
      ack,
      attempt(() => {
        const { code, name } = check(JoinRoomSchema, payload);
        return seat(rooms.join(code, name));
      }),
    );
  });

  socket.on("rejoin", (payload, ack) => {
    if (socket.data.playerId !== payload?.playerId) unseat();
    reply(ack, attempt(() => seat(rooms.rejoin(check(SessionSchema, payload)))));
  });

  socket.on("startGame", (ack) => reply(ack, asPlayer((c, p) => rooms.start(c, p))));
  socket.on("sendSignal", (signal, ack) => reply(ack, asPlayer((c, p) => rooms.sendSignal(c, p, signal))));
  socket.on("jam", (signal, ack) => reply(ack, asPlayer((c, p) => rooms.jam(c, p, signal))));
  socket.on("vote", (target, ack) => reply(ack, asPlayer((c, p) => rooms.vote(c, p, check(PlayerIdSchema, target)))));
  socket.on("guess", (text, ack) => reply(ack, asPlayer((c, p) => rooms.guess(c, p, check(GuessSchema, text)))));
  socket.on("backToLobby", (ack) => reply(ack, asPlayer((c, p) => rooms.backToLobby(c, p))));
  socket.on("leaveRoom", unseat);

  socket.on("disconnect", () => {
    const { code, playerId } = socket.data;
    if (code && playerId) rooms.disconnect(code, playerId);
  });
});

httpServer.listen(PORT, () => {
  log.info({ port: PORT, servingClient: client?.dir ?? false }, "Signal Lost server listening");
});

/** On SIGTERM (a deploy) or Ctrl+C: stop taking new work, let sockets close, then exit. */
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info({ signal }, "shutting down");
  const force = setTimeout(() => {
    log.warn("forcing exit after timeout");
    process.exit(1);
  }, 10_000);
  force.unref();
  io.close(() => {
    log.info("closed cleanly");
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
