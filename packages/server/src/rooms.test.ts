import { afterEach, describe, expect, it, vi } from "vitest";
import { GameError, RoomManager } from "./rooms.js";

function roomWith(names: string[]) {
  const rooms = new RoomManager();
  const [first, ...rest] = names;
  const host = rooms.create(first!);
  const others = rest.map((n) => rooms.join(host.session.code, n));
  return { rooms, host, others, code: host.session.code };
}

afterEach(() => vi.useRealTimers());

describe("RoomManager", () => {
  it("creates a room with a readable 4-letter code and the creator as host", () => {
    const { host } = roomWith(["Ada"]);
    expect(host.session.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(host.room.hostId).toBe(host.session.playerId);
    expect(host.room.players).toEqual([
      { id: host.session.playerId, name: "Ada", isHost: true, connected: true },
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
    expect(() => rooms.create("   ")).toThrow(GameError);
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
    expect(rooms.start(code, host.session.playerId).phase).toBe("playing");
    expect(() => rooms.join(code, "Late")).toThrow(/already started/);
  });

  it("passes host on when the host leaves or disconnects", () => {
    const { rooms, host, others, code } = roomWith(["Ada", "Bob", "Cy"]);
    const afterDrop = rooms.disconnect(code, host.session.playerId)!;
    expect(afterDrop.hostId).toBe(others[0]!.session.playerId);
    const afterLeave = rooms.leave(code, others[0]!.session.playerId)!;
    expect(afterLeave.hostId).toBe(others[1]!.session.playerId);
  });

  it("gives host to the first player back if everyone dropped", () => {
    const { rooms, host, others, code } = roomWith(["Ada", "Bob"]);
    rooms.disconnect(code, others[0]!.session.playerId);
    rooms.disconnect(code, host.session.playerId);
    const back = rooms.rejoin(others[0]!.session);
    expect(back.room.hostId).toBe(others[0]!.session.playerId);
  });

  it("rejects a rejoin with the wrong token", () => {
    const { rooms, host } = roomWith(["Ada"]);
    expect(() => rooms.rejoin({ ...host.session, token: "nope" })).toThrow(/seat/);
  });

  it("deletes a room when the last player leaves", () => {
    const { rooms, host, code } = roomWith(["Ada"]);
    expect(rooms.leave(code, host.session.playerId)).toBeUndefined();
    expect(rooms.roomCount).toBe(0);
  });

  it("deletes a room nobody is connected to after the grace period, unless someone returns", () => {
    vi.useFakeTimers();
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
