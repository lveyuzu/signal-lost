// Exports the background loop as a sprite sheet for the client.
// Usage: node art/export.cjs
const fs = require("fs");
const path = require("path");
const P = require(process.env.CODIXEL || path.join(process.env.HOME, ".claude/skills/codixel/core/pixel.js"));
const { frames, W, H, T, DELAY } = require("./background.cjs");

const outDir = path.join(__dirname, "../packages/client/public/art");
fs.mkdirSync(outDir, { recursive: true });

const sheet = P.pack(frames, { cols: 8 });
P.save(sheet, path.join(outDir, "background.png"));
fs.writeFileSync(
  path.join(outDir, "background.json"),
  JSON.stringify({ frameWidth: W, frameHeight: H, frames: T, cols: sheet.frame.cols, delayMs: DELAY }, null, 2) + "\n",
);
console.log(`background.png: ${sheet.w}x${sheet.h}, ${T} frames, ${sheet.frame.cols} cols`);
