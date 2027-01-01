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

// The title is packed in a single row so CSS can animate it with steps().
const title = require("./title.cjs");
const titleSheet = P.pack(title.frames, { cols: title.T });
P.save(titleSheet, path.join(outDir, "title.png"));
// Its metadata is imported by the TitleArt component, so it lives in src/, not public/.
const srcArt = path.join(__dirname, "../packages/client/src/art");
fs.mkdirSync(srcArt, { recursive: true });
fs.writeFileSync(
  path.join(srcArt, "title.json"),
  JSON.stringify({ frameWidth: title.W, frameHeight: title.H, frames: title.T, delayMs: title.DELAY }, null, 2) + "\n",
);
console.log(`title.png: ${titleSheet.w}x${titleSheet.h}, ${title.T} frames`);
