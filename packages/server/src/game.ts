// Pure game rules: no sockets, no timers. Easy to test.
import {
  COLOR_PALETTE,
  EMOJI_PALETTE,
  GUESSER_POINTS,
  MAX_LINE_POINTS,
  MAX_SIGNAL_NUMBER,
  type Signal,
} from "@signal-lost/shared";
import { GameError } from "./errors.js";

/** Check an untrusted signal from a client and return a clean copy. */
export function parseSignal(raw: unknown): Signal {
  if (typeof raw !== "object" || raw === null) throw new GameError("That's not a signal.");
  const s = raw as Record<string, unknown>;

  switch (s.kind) {
    case "emoji":
      if (!(EMOJI_PALETTE as readonly unknown[]).includes(s.emoji)) {
        throw new GameError("Pick an emoji from the palette.");
      }
      return { kind: "emoji", emoji: s.emoji as string };

    case "color":
      if (!(COLOR_PALETTE as readonly unknown[]).includes(s.color)) {
        throw new GameError("Pick a color from the palette.");
      }
      return { kind: "color", color: s.color as string };

    case "number":
      if (!Number.isInteger(s.value) || (s.value as number) < 0 || (s.value as number) > MAX_SIGNAL_NUMBER) {
        throw new GameError(`Numbers must be whole, from 0 to ${MAX_SIGNAL_NUMBER}.`);
      }
      return { kind: "number", value: s.value as number };

    case "line": {
      const pts = s.points;
      if (!Array.isArray(pts) || pts.length < 2 || pts.length > MAX_LINE_POINTS) {
        throw new GameError("Draw a line first.");
      }
      const points = pts.map((p): [number, number] => {
        const [x, y] = Array.isArray(p) && p.length === 2 ? p : [];
        if (!inUnitRange(x) || !inUnitRange(y)) throw new GameError("That drawing is broken.");
        return [round3(x), round3(y)];
      });
      return { kind: "line", points };
    }

    default:
      throw new GameError("Unknown kind of signal.");
  }
}

function inUnitRange(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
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
