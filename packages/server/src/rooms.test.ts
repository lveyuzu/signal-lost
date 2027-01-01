import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomManager, type RoomManagerOptions } from "./rooms.js";

function roomWith(names: string[], options: RoomManagerOptions = {}) {
  const rooms = new RoomManager(options);
  const [first, ...rest] = names;
  const host = rooms.create(first!);
  const code = host.session.code;
  const others = rest.map((n) => rooms.join(code, n));
  const ids = [host, ...others].map((j) => j.session.playerId);
  return { rooms, host, others, code, ids };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("seats and lobby", () => {
  it("creates a room with a readable 4-letter code and the creator as host", () => {
    const { host } = roomWith(["Ada"]);
    expect(host.session.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(host.room.hostId).toBe(host.session.playerId);
    expect(host.room.players).toEqual([
      { id: host.session.playerId, name: "Ada", isHost: true, connected: true, score: 0 },
    ]);
  });

  it("joins by code case-insensitively and rejects duplicate names", () => {
    const { rooms, code } = roomWith(["Ada"]);
    const bob = rooms.join(code.toLowerCase(), "  Bob  ");
    expect(bob.room.players.map((p) => p.name)).toEqual(["Ada", "Bob"]);
    expect(() => rooms.join(code, "bob")).toThrow(/already has that name/);
  });

  it("rejects bad names, unknown codes and full rooms", () => {
    const { rooms, code } = roomWith(["A", "B", "C", "D", "E", "F", "G", "H"]);
    expect(() => rooms.join(code, "I")).toThrow(/full/);
    expect(() => rooms.join("ZZZZ", "Ada")).toThrow(/No room/);
    expect(() => rooms.create("   ")).toThrow(/Pick a name/);
    expect(() => rooms.create("x".repeat(17))).toThrow(/at most 16/);
  });

  it("only lets the host start, and only with enough connected players", () => {
    const { rooms, host, others, code } = roomWith(["Ada", "Bob"]);
    expect(() => rooms.start(code, host.session.playerId)).toThrow(/at least 3/);
    const cy = rooms.join(code, "Cy");
    expect(() => rooms.start(code, cy.session.playerId)).toThrow(/Only the host/);
    rooms.disconnect(code, others[0]!.session.playerId);
    expect(() => rooms.start(code, host.session.playerId)).toThrow(/at least 3/);
    rooms.rejoin(others[0]!.session);
    rooms.start(code, host.session.playerId);
    expect(rooms.view(code, null).phase).toBe("round");
    expect(() => rooms.join(code, "Late")).toThrow(/already started/);
  });

  it("passes host on when the host leaves or disconnects", () => {
    const { rooms, code, ids } = roomWith(["Ada", "Bob", "Cy"]);
    rooms.disconnect(code, ids[0]!);
    expect(rooms.view(code, null).hostId).toBe(ids[1]);
    rooms.leave(code, ids[1]!);
    expect(rooms.view(code, null).hostId).toBe(ids[2]);
  });

  it("gives host to the first player back if everyone dropped", () => {
    const { rooms, others, code, ids } = roomWith(["Ada", "Bob"]);
    rooms.disconnect(code, ids[1]!);
    rooms.disconnect(code, ids[0]!);
    expect(rooms.rejoin(others[0]!.session).room.hostId).toBe(ids[1]);
  });

  it("rejects a rejoin with the wrong token", () => {
    const { rooms, host } = roomWith(["Ada"]);
    expect(() => rooms.rejoin({ ...host.session, token: "nope" })).toThrow(/seat/);
  });

  it("deletes a room when the last player leaves", () => {
    const { rooms, code, ids } = roomWith(["Ada"]);
    rooms.leave(code, ids[0]!);
    expect(rooms.roomCount).toBe(0);
  });

  it("deletes a room nobody is connected to after the grace period, unless someone returns", () => {
    const deleted: string[] = [];
    const rooms = new RoomManager({ emptyRoomTtlMs: 1000, onRoomDeleted: (c) => deleted.push(c) });
    const a = rooms.create("Ada");
    const b = rooms.create("Bob");
    rooms.disconnect(a.session.code, a.session.playerId);
    rooms.disconnect(b.session.code, b.session.playerId);
    vi.advanceTimersByTime(500);
    rooms.rejoin(b.session);
    vi.advanceTimersByTime(600);
    expect(deleted).toEqual([a.session.code]);
    expect(rooms.roomCount).toBe(1);
  });
});

describe("rounds", () => {
  const words = [{ word: "penguin", category: "Animal" }];
  // The last player to join is always the jammer, so tests are predictable.
  const opts = {
    roundMs: 90_000,
    revealMs: 8_000,
    voteMs: 30_000,
    words,
    pickJammer: (ids: string[]) => ids[ids.length - 1]!,
  };

  function started(names = ["Ada", "Bob", "Cy"]) {
    const r = roomWith(names, opts);
    r.rooms.start(r.code, r.ids[0]!);
    return r;
  }

  it("shows the word only to the transmitter until the reveal", () => {
    const { rooms, code, ids } = started();
    const tx = rooms.view(code, ids[0]!).round!;
    expect(tx.transmitterId).toBe(ids[0]);
    expect(tx.word).toBe("penguin");
    expect(tx.category).toBe("Animal");
    expect(rooms.view(code, ids[1]!).round!.word).toBeUndefined();
    expect(rooms.view(code, null).round!.word).toBeUndefined();
  });

  it("lets only the transmitter send signals, up to the limit", () => {
    const { rooms, code, ids } = started();
    expect(() => rooms.sendSignal(code, ids[1]!, { kind: "emoji", emoji: "🐟" })).toThrow(/Only the transmitter/);
    for (let i = 0; i < 5; i++) rooms.sendSignal(code, ids[0]!, { kind: "number", value: i });
    expect(() => rooms.sendSignal(code, ids[0]!, { kind: "number", value: 9 })).toThrow(/out of signals/);
    expect(rooms.view(code, ids[1]!).round!.signalsLeft).toBe(0);
  });

  it("scores guesses, hides correct answers from others, and ends early when everyone solves it", () => {
    const { rooms, code, ids } = started();
    expect(rooms.guess(code, ids[1]!, "seal")).toEqual({ correct: false });
    vi.advanceTimersByTime(500);
    expect(rooms.guess(code, ids[1]!, "Penguins")).toEqual({ correct: true });

    const mid = rooms.view(code, ids[2]!).round!;
    expect(mid.guesses).toEqual([
      { playerId: ids[1], correct: false, text: "seal" },
      { playerId: ids[1], correct: true, text: undefined },
    ]);
    expect(() => rooms.guess(code, ids[1]!, "penguin")).toThrow(/already got it/);
    expect(() => rooms.guess(code, ids[0]!, "penguin")).toThrow(/know the word/);

    rooms.guess(code, ids[2]!, "penguin");
    const view = rooms.view(code, ids[2]!);
    expect(view.phase).toBe("reveal");
    expect(view.round!.word).toBe("penguin");
    expect(view.round!.guesses[1]!.text).toBe("Penguins");
    expect(view.round!.points).toEqual({ [ids[1]!]: 3, [ids[0]!]: 2, [ids[2]!]: 2 });
    expect(view.players.map((p) => p.score)).toEqual([2, 3, 2]);
  });

  it("throttles rapid guesses", () => {
    const { rooms, code, ids } = started();
    rooms.guess(code, ids[1]!, "a");
    expect(() => rooms.guess(code, ids[1]!, "b")).toThrow(/Slow down/);
  });

  it("runs every player's turn on timers, then a vote, then results, and can go back to the lobby", () => {
    const changes: string[] = [];
    const r = roomWith(["Ada", "Bob", "Cy"], { ...opts, onRoomChanged: (c) => changes.push(c) });
    const { rooms, code, ids } = r;
    rooms.start(code, ids[0]!);

    const transmitters: string[] = [];
    for (let i = 0; i < 3; i++) {
      const v = rooms.view(code, null);
      expect(v.phase).toBe("round");
      expect(v.round!.number).toBe(i + 1);
      transmitters.push(v.round!.transmitterId);
      vi.advanceTimersByTime(90_000);
      expect(rooms.view(code, null).phase).toBe("reveal");
      vi.advanceTimersByTime(8_000);
    }
    expect(transmitters).toEqual(ids);
    expect(rooms.view(code, null).phase).toBe("vote");
    vi.advanceTimersByTime(30_000);
    expect(rooms.view(code, null).phase).toBe("results");
    expect(changes.length).toBeGreaterThan(6);

    expect(() => rooms.backToLobby(code, ids[1]!)).toThrow(/Only the host/);
    rooms.backToLobby(code, ids[0]!);
    const lobby = rooms.view(code, null);
    expect(lobby.phase).toBe("lobby");
    expect(lobby.players.every((p) => p.score === 0)).toBe(true);
  });

  it("ends the round if the transmitter leaves, and skips players who left before their turn", () => {
    const { rooms, code, ids } = started(["Ada", "Bob", "Cy", "Di"]);
    rooms.leave(code, ids[1]!); // Bob leaves before his turn.
    rooms.leave(code, ids[0]!); // Ada, transmitting, walks out.
    expect(rooms.view(code, null).phase).toBe("reveal");
    vi.advanceTimersByTime(8_000);
    expect(rooms.view(code, null).round!.transmitterId).toBe(ids[2]);
  });

  it("goes to results when fewer than two players remain", () => {
    const { rooms, code, ids } = started();
    rooms.leave(code, ids[1]!);
    rooms.leave(code, ids[2]!);
    expect(rooms.view(code, null).phase).toBe("results");
  });
});

describe("the jammer", () => {
  const words = [{ word: "penguin", category: "Animal" }];
  const opts = {
    roundMs: 90_000,
    revealMs: 8_000,
    voteMs: 30_000,
    words,
    pickJammer: (ids: string[]) => ids[ids.length - 1]!,
  };
  const emoji = { kind: "emoji", emoji: "🔥" } as const;

  function game(names = ["Ada", "Bob", "Cy", "Di"]) {
    const r = roomWith(names, opts);
    r.rooms.start(r.code, r.ids[0]!);
    const jammer = r.ids[r.ids.length - 1]!;
    return { ...r, jammer };
  }

  /** Play through every round with nobody solving anything. */
  function skipToVote(rooms: RoomManager, code: string, rounds: number) {
    for (let i = 0; i < rounds; i++) vi.advanceTimersByTime(98_000);
    expect(rooms.view(code, null).phase).toBe("vote");
  }

  it("is told only to the jammer", () => {
    const { rooms, code, ids, jammer } = game();
    expect(rooms.view(code, jammer).role).toBe("jammer");
    for (const id of ids.slice(0, -1)) expect(rooms.view(code, id).role).toBeUndefined();
    expect(rooms.view(code, jammer).round!.canJam).toBe(true);
    expect(rooms.view(code, ids[1]!).round!.canJam).toBeUndefined();
  });

  it("can slip in one fake signal per round that only the transmitter can spot", () => {
    const { rooms, code, ids, jammer } = game();
    rooms.sendSignal(code, ids[0]!, emoji);
    expect(() => rooms.jam(code, ids[1]!, emoji)).toThrow(/Only the jammer/);
    rooms.jam(code, jammer, { kind: "number", value: 7 });
    expect(() => rooms.jam(code, jammer, emoji)).toThrow(/already jammed/);

    const guesser = rooms.view(code, ids[1]!).round!;
    expect(guesser.signals).toEqual([{ signal: emoji }, { signal: { kind: "number", value: 7 } }]);
    expect(guesser.signalsLeft).toBe(3); // the fake one looks used too

    const tx = rooms.view(code, ids[0]!).round!;
    expect(tx.signals.map((s) => s.jammed)).toEqual([false, true]);
    expect(tx.signalsLeft).toBe(4); // but the transmitter keeps all their own

    vi.advanceTimersByTime(90_000);
    expect(rooms.view(code, ids[1]!).round!.signals.map((s) => s.jammed)).toEqual([false, true]);
  });

  it("can't jam their own transmission", () => {
    const { rooms, code, jammer } = game(["Ada", "Bob", "Cy"]);
    vi.advanceTimersByTime(98_000 * 2); // jammer (Cy) transmits in round 3
    expect(rooms.view(code, null).round!.transmitterId).toBe(jammer);
    expect(() => rooms.jam(code, jammer, emoji)).toThrow(/own transmission/);
  });

  it("scores a point for every guesser who misses a jammed word", () => {
    const { rooms, code, ids, jammer } = game();
    rooms.jam(code, jammer, emoji);
    rooms.guess(code, ids[1]!, "penguin"); // Bob solves, Cy misses
    vi.advanceTimersByTime(90_000);
    expect(rooms.view(code, null).round!.points[jammer]).toBe(1);
  });

  it("gets away on a tied vote, and players can't vote for themselves", () => {
    const { rooms, code, ids, jammer } = game();
    skipToVote(rooms, code, 4);
    expect(() => rooms.vote(code, ids[0]!, ids[0]!)).toThrow(/yourself/);
    rooms.vote(code, ids[0]!, jammer);
    rooms.vote(code, ids[1]!, jammer);
    expect(rooms.view(code, ids[0]!).vote).toMatchObject({ voted: [ids[0], ids[1]], mine: jammer });
    rooms.vote(code, ids[2]!, ids[1]!);
    rooms.vote(code, jammer, ids[1]!); // the jammer votes too, to blend in: 2 for them, 2 for Bob
    const v = rooms.view(code, null);
    expect(v.phase).toBe("results");
    // A tie lets the jammer get away.
    expect(v.outcome).toMatchObject({ jammerId: jammer, caught: false, points: { [jammer]: 5 } });
  });

  it("awards catch points when the vote is clear", () => {
    const { rooms, code, ids, jammer } = game();
    skipToVote(rooms, code, 4);
    rooms.vote(code, ids[0]!, jammer);
    rooms.vote(code, ids[1]!, jammer);
    rooms.vote(code, ids[2]!, jammer);
    rooms.vote(code, jammer, ids[0]!);
    const v = rooms.view(code, null);
    expect(v.outcome).toEqual({
      jammerId: jammer,
      caught: true,
      tally: { [jammer]: 3, [ids[0]!]: 1 },
      points: { [ids[0]!]: 3, [ids[1]!]: 3, [ids[2]!]: 3 },
    });
    expect(v.players.find((p) => p.id === ids[0])!.score).toBe(3);
  });

  it("gets away if the vote times out with nobody voting", () => {
    const { rooms, code, jammer } = game();
    skipToVote(rooms, code, 4);
    vi.advanceTimersByTime(30_000);
    expect(rooms.view(code, null).outcome).toMatchObject({ caught: false, points: { [jammer]: 5 } });
  });

  it("ends the game with no winner of the vote if the jammer leaves during it", () => {
    const { rooms, code, jammer } = game();
    skipToVote(rooms, code, 4);
    rooms.leave(code, jammer);
    const v = rooms.view(code, null);
    expect(v.phase).toBe("results");
    expect(v.outcome).toEqual({ caught: false, tally: {}, points: {} });
  });
});
