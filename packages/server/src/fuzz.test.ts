// Property-based tests: throw random input and random sequences of actions at the server
// and check it never crashes and never breaks its own rules.
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIGNALS_PER_ROUND, SignalSchema, type RoomView } from "@signal-lost/shared";
import { GameError } from "./errors.js";
import { parseSignal } from "./game.js";
import { RoomManager } from "./rooms.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Only GameErrors (shown to the player) may escape; anything else is a crash. */
function safely(fn: () => unknown): void {
  try {
    fn();
  } catch (err) {
    if (!(err instanceof GameError)) throw err;
  }
}

describe("parseSignal on arbitrary input", () => {
  it("either returns a valid signal or rejects it with a player-facing error", () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        try {
          const signal = parseSignal(raw);
          expect(SignalSchema.safeParse(signal).success).toBe(true);
        } catch (err) {
          expect(err).toBeInstanceOf(GameError);
        }
      }),
      { numRuns: 2000 },
    );
  });

  it("accepts every well-formed line and keeps its points inside the unit square", () => {
    const point = fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }));
    fc.assert(
      fc.property(fc.array(point, { minLength: 2, maxLength: 256 }), (points) => {
        const s = parseSignal({ kind: "line", points });
        expect(s.kind).toBe("line");
        if (s.kind === "line") for (const [x, y] of s.points) expect(x >= 0 && x <= 1 && y >= 0 && y <= 1).toBe(true);
      }),
    );
  });
});

// ---- Model-based fuzzing of whole games -------------------------------------------------

const NAMES = ["Ada", "Bob", "Cy", "Di", "Eve"];

type Action =
  | { type: "join"; who: number }
  | { type: "start"; who: number }
  | { type: "hostStart" }
  | { type: "hostLobby" }
  | { type: "signal"; who: number; raw: unknown }
  | { type: "jam"; who: number; raw: unknown }
  | { type: "guess"; who: number; text: string }
  | { type: "vote"; who: number; target: number }
  | { type: "disconnect"; who: number }
  | { type: "rejoin"; who: number }
  | { type: "leave"; who: number }
  | { type: "lobby"; who: number }
  | { type: "wait"; ms: number };

const who = fc.integer({ min: 0, max: NAMES.length - 1 });
const signal = fc.oneof(
  fc.constant({ kind: "emoji", emoji: "🔥" }),
  fc.constant({ kind: "number", value: 7 }),
  fc.anything(),
);
// Weighted toward actually playing, so random games reach rounds, reveals, votes and results;
// rare disruptive actions (leaving, dropping out) still happen at any moment.
const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 2, arbitrary: fc.record({ type: fc.constant("start" as const), who }) },
  { weight: 3, arbitrary: fc.record({ type: fc.constant("hostStart" as const) }) },
  { weight: 1, arbitrary: fc.record({ type: fc.constant("hostLobby" as const) }) },
  { weight: 4, arbitrary: fc.record({ type: fc.constant("signal" as const), who, raw: signal }) },
  { weight: 3, arbitrary: fc.record({ type: fc.constant("jam" as const), who, raw: signal }) },
  {
    weight: 6,
    arbitrary: fc.record({
      type: fc.constant("guess" as const),
      who,
      text: fc.oneof(fc.constant("penguin"), fc.string()),
    }),
  },
  { weight: 5, arbitrary: fc.record({ type: fc.constant("vote" as const), who, target: who }) },
  { weight: 5, arbitrary: fc.record({ type: fc.constant("wait" as const), ms: fc.integer({ min: 0, max: 100_000 }) }) },
  { weight: 2, arbitrary: fc.record({ type: fc.constant("lobby" as const), who }) },
  { weight: 1, arbitrary: fc.record({ type: fc.constant("join" as const), who }) },
  { weight: 1, arbitrary: fc.record({ type: fc.constant("disconnect" as const), who }) },
  { weight: 2, arbitrary: fc.record({ type: fc.constant("rejoin" as const), who }) },
  { weight: 1, arbitrary: fc.record({ type: fc.constant("leave" as const), who }) },
);

/** Rules that must hold after every single action, seen from every player. */
function checkInvariants(rooms: RoomManager, code: string, ids: string[]): void {
  const view: RoomView = rooms.view(code, null);
  const present = new Set(view.players.map((p) => p.id));

  expect(present.has(view.hostId)).toBe(true);
  expect(view.players.filter((p) => p.isHost)).toHaveLength(1);
  expect(new Set(view.players.map((p) => p.name.toLowerCase())).size).toBe(view.players.length);
  if (view.phase === "lobby") expect(view.players.every((p) => p.score === 0)).toBe(true);
  expect(view.players.every((p) => Number.isInteger(p.score) && p.score >= 0)).toBe(true);

  const round = view.round;
  if (view.phase === "round" || view.phase === "reveal") expect(round).toBeDefined();
  if (round) {
    expect(round.signalsLeft).toBeGreaterThanOrEqual(0);
    expect(round.signals.length).toBeLessThanOrEqual(SIGNALS_PER_ROUND + 1); // five real + one jam
    expect(new Set(round.solvedBy).size).toBe(round.solvedBy.length);
    expect(round.solvedBy).not.toContain(round.transmitterId);
  }

  const jammers: string[] = [];
  for (const id of ids) {
    if (!present.has(id)) continue;
    const mine = rooms.view(code, id);
    if (mine.role === "jammer") jammers.push(id);
    // The word only ever reaches the transmitter, until the reveal.
    if (mine.round?.word !== undefined && mine.phase === "round") expect(mine.round.transmitterId).toBe(id);
    // Nobody but the transmitter sees which signals were fake, until the reveal.
    if (mine.phase === "round" && mine.round && mine.round.transmitterId !== id) {
      expect(mine.round.signals.every((s) => s.jammed === undefined)).toBe(true);
    }
  }
  expect(jammers.length).toBeLessThanOrEqual(1);
  if (view.phase === "lobby") expect(jammers).toHaveLength(0);
}

describe("random games", () => {
  it("never crash and never break the rules, whatever players do and in whatever order", () => {
    fc.assert(
      fc.property(fc.array(action, { minLength: 60, maxLength: 250 }), (actions) => {
        const rooms = new RoomManager({ words: [{ word: "penguin", category: "Animal" }] });
        const host = rooms.create(NAMES[0]!);
        const code = host.session.code;
        const sessions = new Map([[0, host.session]]);
        const ids = [host.session.playerId];
        for (let i = 1; i < 4; i++) {
          const j = rooms.join(code, NAMES[i]!);
          sessions.set(i, j.session);
          ids.push(j.session.playerId);
        }

        for (const a of actions) {
          if (rooms.roomCount === 0) return; // everyone left: the room is gone, which is fine
          const s = "who" in a ? sessions.get(a.who) : undefined;
          safely(() => {
            switch (a.type) {
              case "join": {
                if (sessions.has(a.who)) return;
                const j = rooms.join(code, NAMES[a.who]!);
                sessions.set(a.who, j.session);
                ids.push(j.session.playerId);
                return;
              }
              case "wait":
                vi.advanceTimersByTime(a.ms);
                return;
              case "hostStart":
                return rooms.start(code, rooms.view(code, null).hostId);
              case "hostLobby":
                return rooms.backToLobby(code, rooms.view(code, null).hostId);
            }
            if (!s) return;
            switch (a.type) {
              case "start":
                return rooms.start(code, s.playerId);
              case "signal":
                return rooms.sendSignal(code, s.playerId, a.raw);
              case "jam":
                return rooms.jam(code, s.playerId, a.raw);
              case "guess":
                vi.advanceTimersByTime(500);
                return rooms.guess(code, s.playerId, a.text);
              case "vote":
                return rooms.vote(code, s.playerId, sessions.get(a.target)?.playerId ?? "nobody");
              case "disconnect":
                return rooms.disconnect(code, s.playerId);
              case "rejoin":
                return rooms.rejoin(s);
              case "leave":
                rooms.leave(code, s.playerId);
                sessions.delete(a.who);
                return;
              case "lobby":
                return rooms.backToLobby(code, s.playerId);
            }
          });
          if (rooms.roomCount > 0) checkInvariants(rooms, code, ids);
        }
      }),
      { numRuns: 300 },
    );
  });
});
