// Types and constants shared by the client and the server.
// Both sides import this file, so the socket messages can't drift apart.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const MAX_NAME_LENGTH = 16;
export const ROOM_CODE_LENGTH = 4;

export const ROUND_MS = 90_000;
export const REVEAL_MS = 8_000;
export const VOTE_MS = 30_000;
export const SIGNALS_PER_ROUND = 5;
export const MAX_GUESS_LENGTH = 32;
export const MAX_LINE_POINTS = 256;
export const MAX_SIGNAL_NUMBER = 999;

/** Points for guessers in the order they solve; everyone after the list gets the last value. */
export const GUESSER_POINTS = [3, 2, 1] as const;
/** Points the transmitter earns for each player who solves their word. */
export const TRANSMITTER_POINTS_PER_SOLVE = 1;
/** The jammer's points for each guesser who misses the word in a round they jammed. */
export const JAM_POINTS_PER_MISS = 1;
/** Points for each player who votes for the jammer, if the jammer is caught. */
export const CATCH_POINTS = 3;
/** Points for the jammer if they get away. */
export const ESCAPE_POINTS = 5;

// The transmitter may only use these, which is half the challenge.
export const EMOJI_PALETTE = [
  "🔥", "💧", "🌊", "❄️", "☀️", "🌙", "⭐", "⚡",
  "🌳", "🌸", "🍎", "🍞", "🧀", "🍬", "☕", "🍷",
  "🐟", "🐦", "🐍", "🐾", "👀", "👂", "👄", "✋",
  "🦵", "❤️", "💀", "😂", "😱", "😴", "🏠", "🚗",
  "✈️", "⛰️", "🎵", "⚽", "💰", "⏰", "🔑", "📦",
  "⬆️", "⬇️", "⬅️", "➡️", "🔄", "➕", "➖", "❌",
] as const;

export const COLOR_PALETTE = [
  "#ef4444", "#f97316", "#facc15", "#22c55e", "#14b8a6", "#3b82f6",
  "#8b5cf6", "#ec4899", "#a16207", "#f5f5f4", "#737373", "#171717",
] as const;

export type Phase = "lobby" | "round" | "reveal" | "vote" | "results";

export type Signal =
  | { kind: "emoji"; emoji: string }
  | { kind: "color"; color: string }
  | { kind: "number"; value: number }
  /** Points are normalized to 0..1 on both axes. */
  | { kind: "line"; points: [number, number][] };

export interface SignalEntry {
  signal: Signal;
  /** Set only for the transmitter (who knows what they sent) and for everyone during the reveal. */
  jammed?: boolean;
}

export interface GuessEntry {
  playerId: string;
  correct: boolean;
  /** Hidden for correct guesses until the reveal, so nobody can copy the answer. */
  text?: string;
}

export interface RoundView {
  number: number;
  total: number;
  transmitterId: string;
  category: string;
  /** Only sent to the transmitter, and to everyone during the reveal. */
  word?: string;
  signals: SignalEntry[];
  /** The transmitter's signals left; fake ones don't count. */
  signalsLeft: number;
  /** Only for the jammer: whether they can still jam this round. */
  canJam?: boolean;
  guesses: GuessEntry[];
  /** Player ids in the order they solved the word. */
  solvedBy: string[];
  /** Points gained this round, by player id. */
  points: Record<string, number>;
  /** Server time when the current phase ends. */
  endsAt: number;
}

export interface PlayerView {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  score: number;
}

/** What one player is allowed to see. Each player gets their own copy. */
export interface RoomView {
  code: string;
  phase: Phase;
  hostId: string;
  players: PlayerView[];
  round?: RoundView;
  /** Only in your own view, and only if you are the jammer. */
  role?: "jammer";
  vote?: VoteView;
  /** Shown to everyone once the game is over. */
  outcome?: Outcome;
  /** Server clock when this view was made, so clients can correct for clock skew. */
  now: number;
}

export interface VoteView {
  endsAt: number;
  /** Who has voted so far (not for whom). */
  voted: string[];
  /** Your own vote, if you cast one. */
  mine?: string;
}

export interface Outcome {
  /** Undefined if the jammer left before the end. */
  jammerId?: string;
  caught: boolean;
  /** Votes received, by player id. */
  tally: Record<string, number>;
  /** Points from the vote, by player id. */
  points: Record<string, number>;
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
  sendSignal: (signal: Signal, ack: (res: Result) => void) => void;
  jam: (signal: Signal, ack: (res: Result) => void) => void;
  vote: (targetId: string, ack: (res: Result) => void) => void;
  guess: (text: string, ack: (res: Result<{ correct: boolean }>) => void) => void;
  backToLobby: (ack: (res: Result) => void) => void;
}

export interface ServerToClientEvents {
  room: (room: RoomView) => void;
}

export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}
