// Integration tests: a real HTTP + Socket.IO server on a random port, talked to by real clients.
import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClientToServerEvents, JoinResult, RoomView, ServerToClientEvents } from "@signal-lost/shared";
import { createApp, type App } from "./app.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: App;
let url: string;
const clients: Client[] = [];

async function start(options: Parameters<typeof createApp>[0] = {}) {
  app = createApp({ serveClient: false, ...options });
  await new Promise<void>((r) => app.httpServer.listen(0, r));
  url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
}

async function client(): Promise<Client> {
  const c: Client = connect(url, { forceNew: true, transports: ["websocket"] });
  clients.push(c);
  await new Promise<void>((r) => c.on("connect", () => r()));
  return c;
}

/** Emit with an acknowledgement and wait for it. */
function call<T>(c: Client, event: string, ...args: unknown[]): Promise<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Promise((r) => (c.emit as any)(event, ...args, r));
}

/** The next room update this client receives that matches. */
function nextRoom(c: Client, match: (r: RoomView) => boolean = () => true): Promise<RoomView> {
  return new Promise((resolve) => {
    const on = (r: RoomView) => {
      if (!match(r)) return;
      c.off("room", on);
      resolve(r);
    };
    c.on("room", on);
  });
}

beforeEach(async () => start({ rooms: { words: [{ word: "penguin", category: "Animal" }] } }));
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await app.close();
});

describe("HTTP", () => {
  it("reports health and 404s unknown paths", async () => {
    const ok = await fetch(`${url}/health`);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, rooms: 0 });
    expect((await fetch(`${url}/nope`)).status).toBe(404);
  });
});

describe("socket protocol", () => {
  it("rejects malformed payloads at the boundary", async () => {
    const c = await client();
    expect(await call(c, "createRoom", { name: 42 })).toEqual({ ok: false, error: "That request didn't look right." });
    expect(await call(c, "joinRoom", "not an object")).toEqual({ ok: false, error: "That request didn't look right." });
    expect(await call(c, "rejoin", { code: "ABCD" })).toEqual({ ok: false, error: "That request didn't look right." });
    expect(await call(c, "startGame")).toEqual({ ok: false, error: "You're not in a room." });
  });

  it("sends each player their own view: only the transmitter receives the word", async () => {
    const [a, b, c] = [await client(), await client(), await client()];
    const host = await call<JoinResult>(a, "createRoom", { name: "Ada" });
    if (!host.ok) throw new Error(host.error);
    const code = host.session.code;
    await call(b, "joinRoom", { code, name: "Bob" });
    await call(c, "joinRoom", { code, name: "Cy" });

    const views = [a, b, c].map((s) => nextRoom(s, (r) => r.phase === "round"));
    expect(await call(a, "startGame")).toEqual({ ok: true });
    const [va, vb, vc] = await Promise.all(views);

    const all = [va!, vb!, vc!];
    const tx = all.find((v) => v.round!.word !== undefined)!;
    expect(all.filter((v) => v.round!.word !== undefined)).toHaveLength(1);
    expect(tx.round!.word).toBe("penguin");
    // The raw payloads of the other two contain no trace of the word.
    for (const v of all) if (v !== tx) expect(JSON.stringify(v)).not.toContain("penguin");
    // Exactly one player is told they are the jammer.
    expect(all.filter((v) => v.role === "jammer")).toHaveLength(1);
  });

  it("lets a player rejoin their seat from a new connection", async () => {
    const a = await client();
    const res = await call<JoinResult>(a, "createRoom", { name: "Ada" });
    if (!res.ok) throw new Error(res.error);
    a.close();

    const again = await client();
    const back = await call<JoinResult>(again, "rejoin", res.session);
    expect(back.ok && back.room.players[0]).toMatchObject({ name: "Ada", connected: true });
    const forged = await call<JoinResult>(again, "rejoin", { ...res.session, token: "guess" });
    expect(forged).toEqual({ ok: false, error: "Your seat in that room is gone." });
  });
});

describe("a whole game over the wire", () => {
  it("runs signals, a jam, guesses, the vote and the return to the lobby", async () => {
    await app.close();
    await start({
      rooms: { words: [{ word: "penguin", category: "Animal" }], revealMs: 20, pickJammer: (ids) => ids[2]! },
    });
    const socks = [await client(), await client(), await client()];
    const host = await call<JoinResult>(socks[0]!, "createRoom", { name: "Ada" });
    if (!host.ok) throw new Error(host.error);
    const code = host.session.code;
    await call(socks[1]!, "joinRoom", { code, name: "Bob" });
    await call(socks[2]!, "joinRoom", { code, name: "Cy" });

    for (let round = 0; round < 3; round++) {
      const started = nextRoom(socks[0]!, (r) => r.phase === "round" && r.round!.number === round + 1);
      if (round === 0) await call(socks[0]!, "startGame");
      const view = await started;
      const tx = view.players.findIndex((p) => p.id === view.round!.transmitterId);
      expect(await call(socks[tx]!, "sendSignal", { kind: "emoji", emoji: "🐟" })).toEqual({ ok: true });
      if (tx !== 2) expect(await call(socks[2]!, "jam", { kind: "number", value: 3 })).toEqual({ ok: true });
      const revealed = nextRoom(socks[0]!, (r) => r.phase === "reveal");
      for (let i = 0; i < 3; i++) {
        if (i === tx) continue;
        expect(await call(socks[i]!, "guess", "Penguins")).toEqual({ ok: true, correct: true });
      }
      await revealed;
    }

    const voting = await nextRoom(socks[0]!, (r) => r.phase === "vote");
    const ids = voting.players.map((p) => p.id);
    const finished = nextRoom(socks[0]!, (r) => r.phase === "results");
    await call(socks[0]!, "vote", ids[2]);
    await call(socks[1]!, "vote", ids[2]);
    await call(socks[2]!, "vote", ids[0]);
    const results = await finished;
    expect(results.outcome).toMatchObject({ jammerId: ids[2], caught: true });

    const lobby = nextRoom(socks[1]!, (r) => r.phase === "lobby");
    expect(await call(socks[0]!, "backToLobby")).toEqual({ ok: true });
    expect((await lobby).players.every((p) => p.score === 0)).toBe(true);

    // Leaving frees the seat and hands host to the next player.
    const after = nextRoom(socks[1]!, (r) => r.players.length === 2);
    socks[0]!.emit("leaveRoom");
    expect((await after).hostId).toBe(ids[1]);
  });
});

describe("abuse protection", () => {
  it("rate-limits a flood of events and recovers afterwards", async () => {
    await app.close();
    await start({ eventsPerSecond: 50, eventBurst: 10 });
    const c = await client();
    const results = await Promise.all(
      Array.from({ length: 25 }, () => call<{ ok: boolean; error?: string }>(c, "startGame")),
    );
    const limited = results.filter((r) => r.error === "Slow down a little.").length;
    expect(limited).toBe(15);
    await new Promise((r) => setTimeout(r, 100)); // 50/s refills 5 tokens
    expect(await call(c, "startGame")).toEqual({ ok: false, error: "You're not in a room." });
  });

  it("drops a connection that sends an oversized message", async () => {
    const c = await client();
    const gone = new Promise<string>((r) => c.on("disconnect", (why) => r(why)));
    c.emit("guess", "x".repeat(64_000), () => {});
    expect(await gone).toBe("transport close");
  });
});
