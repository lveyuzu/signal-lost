// Types and constants shared by the client and the server.
// Both sides import this file, so the socket messages can't drift apart.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const MAX_NAME_LENGTH = 16;
export const ROOM_CODE_LENGTH = 4;

export type Phase = "lobby" | "playing";

export interface PlayerView {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
}

/** What every player in a room is allowed to see. */
export interface RoomView {
  code: string;
  phase: Phase;
  hostId: string;
  players: PlayerView[];
}

/** Kept by the client so it can rejoin after a refresh or a dropped connection. */
export interface Session {
  code: string;
  playerId: string;
  token: string;
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type JoinResult = Result<{ session: Session; room: RoomView }>;

export interface ClientToServerEvents {
  createRoom: (payload: { name: string }, ack: (res: JoinResult) => void) => void;
  joinRoom: (payload: { code: string; name: string }, ack: (res: JoinResult) => void) => void;
  rejoin: (payload: Session, ack: (res: JoinResult) => void) => void;
  leaveRoom: () => void;
  startGame: (ack: (res: Result) => void) => void;
}

export interface ServerToClientEvents {
  room: (room: RoomView) => void;
}

export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}
