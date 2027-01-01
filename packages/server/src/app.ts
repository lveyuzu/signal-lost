import { createServer, type Server as HttpServer } from "node:http";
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
import { GameError, RoomManager, type RoomManagerOptions } from "./rooms.js";
import { clientHandler } from "./static.js";

interface SocketData {
  code?: string;
  playerId?: string;
}

/** No legitimate message comes close to this (the biggest is a 256-point drawing). */
const MAX_MESSAGE_BYTES = 32_000;

export interface AppOptions {
  /** Allowed origin for cross-origin clients (the Vite dev server). */
  clientOrigin?: string;
  /** Per-connection limit on socket events: short bursts are fine, sustained spam is dropped. */
  eventsPerSecond?: number;
  eventBurst?: number;
  /** Serve the built client from this process, if it has been built. */
  serveClient?: boolean;
  rooms?: Omit<RoomManagerOptions, "onRoomChanged" | "onRoomDeleted">;
}

export interface App {
  httpServer: HttpServer;
  io: Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
  rooms: RoomManager;
  /** Stop accepting work (health turns 503) and close every connection. */
  close(): Promise<void>;
}

/** Builds the HTTP server, the socket layer and the game, without listening on a port. */
export function createApp(options: AppOptions = {}): App {
  const EVENTS_PER_SECOND = options.eventsPerSecond ?? 15;
  const EVENT_BURST = options.eventBurst ?? 30;
  const client = options.serveClient === false ? undefined : clientHandler();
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
    cors: { origin: options.clientOrigin ?? "http://localhost:5173" },
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
  });

  const playerChannel = (playerId: string) => `player:${playerId}`;

  /** Send every player in the room their own view (only the transmitter sees the word). */
  function broadcast(code: string): void {
    for (const playerId of rooms.playerIds(code)) {
      io.to(playerChannel(playerId)).emit("room", rooms.view(code, playerId));
    }
  }

  const rooms = new RoomManager({
    ...options.rooms,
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
      reply(
        ack,
        attempt(() => seat(rooms.rejoin(check(SessionSchema, payload)))),
      );
    });

    socket.on("startGame", (ack) =>
      reply(
        ack,
        asPlayer((c, p) => rooms.start(c, p)),
      ),
    );
    socket.on("sendSignal", (signal, ack) =>
      reply(
        ack,
        asPlayer((c, p) => rooms.sendSignal(c, p, signal)),
      ),
    );
    socket.on("jam", (signal, ack) =>
      reply(
        ack,
        asPlayer((c, p) => rooms.jam(c, p, signal)),
      ),
    );
    socket.on("vote", (target, ack) =>
      reply(
        ack,
        asPlayer((c, p) => rooms.vote(c, p, check(PlayerIdSchema, target))),
      ),
    );
    socket.on("guess", (text, ack) =>
      reply(
        ack,
        asPlayer((c, p) => rooms.guess(c, p, check(GuessSchema, text))),
      ),
    );
    socket.on("backToLobby", (ack) =>
      reply(
        ack,
        asPlayer((c, p) => rooms.backToLobby(c, p)),
      ),
    );
    socket.on("leaveRoom", unseat);

    socket.on("disconnect", () => {
      const { code, playerId } = socket.data;
      if (code && playerId) rooms.disconnect(code, playerId);
    });
  });

  return {
    httpServer,
    io,
    rooms,
    close: () =>
      new Promise<void>((resolve) => {
        shuttingDown = true;
        io.close(() => resolve());
      }),
  };
}
