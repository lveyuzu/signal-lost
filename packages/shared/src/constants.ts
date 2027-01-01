// Game rules and limits shared by the client and the server.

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
  "🔥",
  "💧",
  "🌊",
  "❄️",
  "☀️",
  "🌙",
  "⭐",
  "⚡",
  "🌳",
  "🌸",
  "🍎",
  "🍞",
  "🧀",
  "🍬",
  "☕",
  "🍷",
  "🐟",
  "🐦",
  "🐍",
  "🐾",
  "👀",
  "👂",
  "👄",
  "✋",
  "🦵",
  "❤️",
  "💀",
  "😂",
  "😱",
  "😴",
  "🏠",
  "🚗",
  "✈️",
  "⛰️",
  "🎵",
  "⚽",
  "💰",
  "⏰",
  "🔑",
  "📦",
  "⬆️",
  "⬇️",
  "⬅️",
  "➡️",
  "🔄",
  "➕",
  "➖",
  "❌",
] as const;

export const COLOR_PALETTE = [
  "#ef4444",
  "#f97316",
  "#facc15",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#a16207",
  "#f5f5f4",
  "#737373",
  "#171717",
] as const;
