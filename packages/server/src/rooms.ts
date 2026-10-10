import { randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROOM_CODE_LENGTH,
  normalizeRoomCode,
  type Phase,
  type RoomView,
  type Session,
} from "@signal-lost/shared";

/** An error whose message is safe to show to the player. */
export class GameError extends Error {}

interface Player {
  id: string;
  token: string;
  name: string;
  connected: boolean;
}

interface Room {
  code: string;
  phase: Phase;
  hostId: string;
  players: Player[];
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

// No I, O, 0 or 1, so codes are easy to read aloud.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export interface RoomManagerOptions {
  /** How long a room with nobody connected survives before it is deleted. */
  emptyRoomTtlMs?: number;
  onRoomDeleted?: (code: string) => void;
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private readonly emptyRoomTtlMs: number;
  private readonly onRoomDeleted?: (code: string) => void;

  constructor(options: RoomManagerOptions = {}) {
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? 60_000;
    this.onRoomDeleted = options.onRoomDeleted;
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  create(rawName: string): { session: Session; room: RoomView } {
    const name = validateName(rawName);
    const code = this.newCode();
    const player = newPlayer(name);
    const room: Room = { code, phase: "lobby", hostId: player.id, players: [player] };
    this.rooms.set(code, room);
    return { session: sessionOf(room, player), room: toView(room) };
  }

  join(rawCode: string, rawName: string): { session: Session; room: RoomView } {
    const room = this.getRoom(rawCode);
    const name = validateName(rawName);
    if (room.phase !== "lobby") throw new GameError("That game has already started.");
    if (room.players.length >= MAX_PLAYERS) throw new GameError("That room is full.");
    if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      throw new GameError("Someone in that room already has that name.");
    }
    const player = newPlayer(name);
    room.players.push(player);
    this.cancelCleanup(room);
    return { session: sessionOf(room, player), room: toView(room) };
  }

  rejoin(session: Session): { session: Session; room: RoomView } {
    const room = this.getRoom(session.code);
    const player = room.players.find((p) => p.id === session.playerId);
    if (!player || player.token !== session.token) {
      throw new GameError("Your seat in that room is gone.");
    }
    player.connected = true;
    // If the host is still away, the first player back takes over.
    if (!room.players.find((p) => p.id === room.hostId)?.connected) room.hostId = player.id;
    this.cancelCleanup(room);
    return { session: sessionOf(room, player), room: toView(room) };
  }

  /** The player's connection dropped; they keep their seat and can rejoin. */
  disconnect(code: string, playerId: string): RoomView | undefined {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player) return undefined;
    player.connected = false;
    if (room.hostId === playerId) this.passHost(room);
    if (room.players.every((p) => !p.connected)) this.scheduleCleanup(room);
    return toView(room);
  }

  /** The player chose to leave; their seat is freed. */
  leave(code: string, playerId: string): RoomView | undefined {
    const room = this.rooms.get(code);
    if (!room) return undefined;
    room.players = room.players.filter((p) => p.id !== playerId);
    if (room.players.length === 0) {
      this.deleteRoom(room);
      return undefined;
    }
    if (room.hostId === playerId) this.passHost(room);
    if (room.players.every((p) => !p.connected)) this.scheduleCleanup(room);
    return toView(room);
  }

  start(code: string, playerId: string): RoomView {
    const room = this.getRoom(code);
    if (room.hostId !== playerId) throw new GameError("Only the host can start the game.");
    if (room.phase !== "lobby") throw new GameError("The game has already started.");
    const connected = room.players.filter((p) => p.connected).length;
    if (connected < MIN_PLAYERS) {
      throw new GameError(`You need at least ${MIN_PLAYERS} players to start.`);
    }
    room.phase = "playing";
    return toView(room);
  }

  private getRoom(rawCode: string): Room {
    const room = this.rooms.get(normalizeRoomCode(rawCode));
    if (!room) throw new GameError("No room with that code.");
    return room;
  }

  /** Give host to the longest-seated connected player, if any. */
  private passHost(room: Room): void {
    const next = room.players.find((p) => p.connected && p.id !== room.hostId);
    if (next) room.hostId = next.id;
    else if (!room.players.some((p) => p.id === room.hostId) && room.players[0]) {
      room.hostId = room.players[0].id;
    }
  }

  private scheduleCleanup(room: Room): void {
    this.cancelCleanup(room);
    room.cleanupTimer = setTimeout(() => this.deleteRoom(room), this.emptyRoomTtlMs);
    room.cleanupTimer.unref?.();
  }

  private cancelCleanup(room: Room): void {
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
    room.cleanupTimer = undefined;
  }

  private deleteRoom(room: Room): void {
    this.cancelCleanup(room);
    if (this.rooms.get(room.code) === room) {
      this.rooms.delete(room.code);
      this.onRoomDeleted?.(room.code);
    }
  }

  private newCode(): string {
    for (;;) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
  }
}

function validateName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new GameError("Pick a name first.");
  if (name.length > MAX_NAME_LENGTH) {
    throw new GameError(`Names can be at most ${MAX_NAME_LENGTH} characters.`);
  }
  return name;
}

function newPlayer(name: string): Player {
  return { id: randomUUID(), token: randomBytes(24).toString("base64url"), name, connected: true };
}

function sessionOf(room: Room, player: Player): Session {
  return { code: room.code, playerId: player.id, token: player.token };
}

function toView(room: Room): RoomView {
  return {
    code: room.code,
    phase: room.phase,
    hostId: room.hostId,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
      connected: p.connected,
    })),
  };
}
