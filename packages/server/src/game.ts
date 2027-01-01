// Pure game rules: no sockets, no timers. Easy to test.
import { GUESSER_POINTS, SignalSchema, type Signal } from "@signal-lost/shared";
import { GameError } from "./errors.js";

/** Check an untrusted signal from a client and return a clean copy (extra fields dropped, points rounded). */
export function parseSignal(raw: unknown): Signal {
  const res = SignalSchema.safeParse(raw);
  if (!res.success) throw new GameError(res.error.issues[0]?.message ?? "That's not a signal.");
  return res.data;
}

/** Lowercase, drop accents, spaces and punctuation: "Ice-Cream!" -> "icecream". */
export function normalizeGuess(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Forgiving match: ignores case, spacing and a plural ending. */
export function isCorrectGuess(guess: string, word: string): boolean {
  const g = normalizeGuess(guess);
  const w = normalizeGuess(word);
  if (!g) return false;
  if (g === w || g === `${w}s` || g === `${w}es`) return true;
  return g.length >= 3 && (`${g}s` === w || `${g}es` === w);
}

/** Points for the n-th solver (0-based). */
export function guesserPoints(position: number): number {
  return GUESSER_POINTS[Math.min(position, GUESSER_POINTS.length - 1)]!;
}
