import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sirv from "sirv";

/**
 * Serves the built client, if there is one, so a single process runs the whole game.
 * Hashed assets are cached for a year; index.html is never cached, so deploys show up at once.
 */
export function clientHandler() {
  const here = dirname(fileURLToPath(import.meta.url));
  const dir = process.env.CLIENT_DIST ?? resolve(here, "../../client/dist");
  if (!existsSync(resolve(dir, "index.html"))) return undefined;
  return {
    dir,
    handle: sirv(dir, {
      single: true, // unknown paths fall back to index.html (invite links like /?room=ABCD)
      etag: true,
      gzip: true,
      setHeaders(res, pathname) {
        res.setHeader(
          "Cache-Control",
          pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
        );
      },
    }),
  };
}
