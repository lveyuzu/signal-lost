import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clientHandler } from "./static.js";

let server: Server;
let url: string;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "signal-lost-client-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>Signal Lost</title>");
  writeFileSync(join(dir, "assets", "app-abc123.js"), "console.log('hi')");
  process.env.CLIENT_DIST = dir;
  const client = clientHandler()!;
  server = createServer((req, res) => client.handle(req, res, () => void res.writeHead(404).end()));
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  delete process.env.CLIENT_DIST;
  server.close();
});

describe("clientHandler", () => {
  it("serves index.html uncached, so new deploys show up immediately", async () => {
    const res = await fetch(url + "/");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(await res.text()).toContain("Signal Lost");
  });

  it("caches hashed assets for a year", async () => {
    const res = await fetch(url + "/assets/app-abc123.js");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  });

  it("falls back to the app for unknown paths, so invite links work", async () => {
    const res = await fetch(url + "/anything/here?room=ABCD");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Signal Lost");
  });

  it("returns nothing to serve when the client hasn't been built", () => {
    process.env.CLIENT_DIST = join(tmpdir(), "does-not-exist-signal-lost");
    expect(clientHandler()).toBeUndefined();
  });
});
