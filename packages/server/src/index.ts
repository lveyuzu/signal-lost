// Starts the server: reads configuration from the environment, listens, and shuts down cleanly.
import { createApp } from "./app.js";
import { log } from "./log.js";

const PORT = Number(process.env.PORT ?? 3001);
/** Optional overrides (used by the end-to-end tests to keep games short). */
const ms = (name: string) => (process.env[name] ? Number(process.env[name]) : undefined);

const app = createApp({
  clientOrigin: process.env.CLIENT_ORIGIN,
  rooms: { roundMs: ms("ROUND_MS"), revealMs: ms("REVEAL_MS"), voteMs: ms("VOTE_MS") },
});

app.httpServer.listen(PORT, () => log.info({ port: PORT }, "Signal Lost server listening"));

let stopping = false;
/** On SIGTERM (a deploy) or Ctrl+C: stop taking new work, let sockets close, then exit. */
function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "shutting down");
  setTimeout(() => {
    log.warn("forcing exit after timeout");
    process.exit(1);
  }, 10_000).unref();
  void app.close().then(() => {
    log.info("closed cleanly");
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
