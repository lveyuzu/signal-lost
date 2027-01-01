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
import { GameError, RoomManager } from "./rooms.js";

interface SocketData {
  code?: string;
  playerId?: string;
}

const PORT = Number(process.env.PORT ?? 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";

const httpServer = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, rooms: rooms.roomCount }));
    return;
  }
  res.writeHead(404).end();
});

const io = new Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>(httpServer, {
  cors: { origin: CLIENT_ORIGIN },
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
  onRoomDeleted: (code) => console.log(`room ${code} deleted`),
});

/** Turn thrown GameErrors into { ok: false } replies; anything else is a bug. */
function attempt<T extends object>(fn: () => T | void): Result<T> {
  try {
    return { ok: true, ...(fn() ?? ({} as T)) };
  } catch (err) {
    if (err instanceof GameError) return { ok: false, error: err.message };
    console.error(err);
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
    reply(ack, attempt(() => seat(rooms.create(check(CreateRoomSchema, payload).name))));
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
  console.log(`Signal Lost server listening on http://localhost:${PORT}`);
});
