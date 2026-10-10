import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, Session, ServerToClientEvents } from "@signal-lost/shared";

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

// Empty means "same origin" (the Vite proxy in dev).
const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? "";

export const socket: GameSocket = io(SERVER_URL, { autoConnect: true });

// sessionStorage is per tab, so you can open several tabs to play as several people.
const SESSION_KEY = "signal-lost:session";

export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null): void {
  if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else sessionStorage.removeItem(SESSION_KEY);
}
