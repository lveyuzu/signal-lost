import { createServer } from "node:http";
import { Server } from "socket.io";
import type {
  ClientToServerEvents,
  JoinResult,
  Result,
  RoomView,
  ServerToClientEvents,
  Session,
} from "@signal-lost/shared";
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

const rooms = new RoomManager({
  onRoomDeleted: (code) => console.log(`room ${code} deleted`),
});

function broadcast(room: RoomView | undefined): void {
  if (room) io.to(room.code).emit("room", room);
}

/** Turn thrown GameErrors into { ok: false } replies; anything else is a bug. */
function attempt<T extends object>(fn: () => T): Result<T> {
  try {
    return { ok: true, ...fn() };
  } catch (err) {
    if (err instanceof GameError) return { ok: false, error: err.message };
    console.error(err);
    return { ok: false, error: "Something went wrong on the server." };
  }
}

io.on("connection", (socket) => {
  const seat = (joined: { session: Session; room: RoomView }) => {
    // One seat per socket: leave any previous room first.
    if (socket.data.code && socket.data.playerId) {
      socket.leave(socket.data.code);
      broadcast(rooms.leave(socket.data.code, socket.data.playerId));
    }
    socket.data.code = joined.session.code;
    socket.data.playerId = joined.session.playerId;
    socket.join(joined.session.code);
    socket.to(joined.session.code).emit("room", joined.room);
    return joined;
  };

  const reply = (ack: unknown, res: Result<object>) => {
    if (typeof ack === "function") ack(res);
  };

  socket.on("createRoom", (payload, ack) => {
    const res: JoinResult = attempt(() => seat(rooms.create(payload?.name)));
    reply(ack, res);
  });

  socket.on("joinRoom", (payload, ack) => {
    const res: JoinResult = attempt(() => seat(rooms.join(String(payload?.code ?? ""), payload?.name)));
    reply(ack, res);
  });

  socket.on("rejoin", (payload, ack) => {
    const res: JoinResult = attempt(() => seat(rooms.rejoin(payload)));
    reply(ack, res);
  });

  socket.on("startGame", (ack) => {
    const { code, playerId } = socket.data;
    const res = attempt(() => {
      if (!code || !playerId) throw new GameError("You're not in a room.");
      broadcast(rooms.start(code, playerId));
      return {};
    });
    reply(ack, res);
  });

  socket.on("leaveRoom", () => {
    const { code, playerId } = socket.data;
    if (!code || !playerId) return;
    socket.leave(code);
    socket.data = {};
    broadcast(rooms.leave(code, playerId));
  });

  socket.on("disconnect", () => {
    const { code, playerId } = socket.data;
    if (code && playerId) broadcast(rooms.disconnect(code, playerId));
  });
});

httpServer.listen(PORT, () => {
  console.log(`Signal Lost server listening on http://localhost:${PORT}`);
});
