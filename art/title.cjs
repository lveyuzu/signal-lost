// Signal Lost: animated pixel title, drawn in code.
// Usage: node art/title.cjs   (writes art/preview/title-*)
const path = require("path");
const P = require(process.env.CODIXEL || path.join(process.env.HOME, ".claude/skills/codixel/core/pixel.js"));

const T = 24,
  DELAY = 100;
const OUT = path.join(__dirname, "preview");
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

// Chunky 9px-tall letters: 2px verticals, 1px horizontals.
const GLYPHS = {
  S: [".#####.", "##...##", "##.....", "##.....", ".#####.", ".....##", ".....##", "##...##", ".#####."],
  I: ["######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "######"],
  G: [".#####.", "##...##", "##.....", "##.....", "##.####", "##...##", "##...##", "##...##", ".######"],
  N: ["##...##", "###..##", "###..##", "####.##", "##.####", "##..###", "##..###", "##...##", "##...##"],
  A: [".#####.", "##...##", "##...##", "##...##", "#######", "##...##", "##...##", "##...##", "##...##"],
  L: ["##.....", "##.....", "##.....", "##.....", "##.....", "##.....", "##.....", "##.....", "#######"],
  O: [".#####.", "##...##", "##...##", "##...##", "##...##", "##...##", "##...##", "##...##", ".#####."],
  T: ["######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."],
};

// Sunset fill: gold at the top to coral-rose at the bottom (hue-shifted ramp).
const FILL = P.hueRamp(5, { hue: 22, shift: 38, sat: 0.9, satDrop: 0.2, light: [0.5, 0.84] });
const MINT = P.hueRamp(5, { hue: 162, shift: 20, sat: 0.8, satDrop: 0.2, light: [0.42, 0.82] });
const OUTLINE_LIT = hex("#5a2a5c"),
  OUTLINE = hex("#1a0f28"),
  SHADOW = hex("#120a1e");
const STEEL = FILL[1],
  STEEL_LIT = FILL[3];
const BEACON = ["#7a1e2e", "#ff5a4e", "#ffd0b8"].map((c) => P.col(hex(c)));
const SIGNAL = hex("#5cf2c8");

const TOP = 17; // letter top row (room above for the tower and its signal arcs)
const TOWER_X = 4,
  TOWER_BASE = TOP + 8,
  TOWER_TOP = TOP - 9;

/** Lay out a word; returns [{ ch, x }] and the end x. */
function layout(word, x) {
  const out = [];
  for (const ch of word) {
    out.push({ ch, x });
    x += GLYPHS[ch][0].length + 1;
  }
  return { letters: out, end: x - 1 };
}

const signal = layout("SIGNAL", 12);
const lost = layout("LOST", signal.end + 5);
const W = lost.end + 4,
  H = TOP + 9 + 3;

function drawGlyph(b, ch, x0, y0, ramp, opt = {}) {
  const rows = GLYPHS[ch],
    pal = ramp.map(P.col);
  rows.forEach((row, y) => {
    if (opt.scanlines && y % 2 === 1) return;
    const shift = opt.slice ? (y < 4 ? opt.slice[0] : opt.slice[1]) : 0;
    [...row].forEach((c, x) => {
      if (c !== "#") return;
      const v = 1 - y / (rows.length - 1);
      b.pset(x0 + x + shift, y0 + y, pal[P.band(v, pal.length, x0 + x, y0 + y, 0.4)]);
    });
  });
}

function drawTower(b) {
  // A slim lattice tower, taller than the letters so it can't be read as one, lit on the right.
  const legTop = TOWER_TOP + 4;
  const half = (y) => Math.round(1 + ((y - legTop) / (TOWER_BASE - legTop)) * 2.6);
  for (let y = legTop; y <= TOWER_BASE; y++) {
    b.pset(TOWER_X - half(y), y, STEEL);
    b.pset(TOWER_X + half(y), y, STEEL_LIT);
  }
  // X bracing between struts.
  for (let y0 = legTop; y0 + 4 <= TOWER_BASE + 1; y0 += 4) {
    const y1 = Math.min(y0 + 4, TOWER_BASE);
    for (let x = TOWER_X - half(y0); x <= TOWER_X + half(y0); x++) b.pset(x, y0, STEEL);
    for (let k = 1; k < y1 - y0; k++) {
      const u = k / (y1 - y0);
      b.pset(Math.round(P.lerp(TOWER_X - half(y0), TOWER_X + half(y1), u)), y0 + k, STEEL);
      b.pset(Math.round(P.lerp(TOWER_X + half(y0), TOWER_X - half(y1), u)), y0 + k, STEEL);
    }
  }
  // Mast with a crossbar.
  for (let y = TOWER_TOP + 1; y < legTop; y++) b.pset(TOWER_X, y, STEEL);
  for (let x = TOWER_X - 2; x <= TOWER_X + 2; x++) b.pset(x, TOWER_TOP + 2, x > TOWER_X ? STEEL_LIT : STEEL);
}

function frame(t) {
  const b = new P.Buf(W, H);
  for (const { ch, x } of signal.letters) drawGlyph(b, ch, x, TOP, FILL);

  // Every loop, "LOST" drops out for a moment: a sliced, mint flash, then scanlines.
  const g = t - 17;
  for (const { ch, x } of lost.letters) {
    if (g === 0) drawGlyph(b, ch, x, TOP, MINT, { slice: [2, -1] });
    else if (g === 1) drawGlyph(b, ch, x, TOP, FILL, { scanlines: true });
    else if (g === 2) drawGlyph(b, ch, x + 1, TOP, MINT);
    else drawGlyph(b, ch, x, TOP, FILL);
  }

  // Crisp edge: rim light from the top right, then a two-tone outline and a drop shadow.
  let out = P.selout(P.rimLight(b, FILL, { dir: [1, -1] }), OUTLINE_LIT, OUTLINE, { dir: [1, -1] });
  const final = new P.Buf(out.w, out.h + 1);
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) if (out.px[y * out.w + x] >>> 24) final.pset(x, y + 1, P.col(SHADOW));
  final.sprite(out, 0, 0);

  // The tower goes on after the outline so its lattice stays open; shift by the outline's 1px.
  const tower = new P.Buf(W, H);
  drawTower(tower);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = tower.px[y * W + x];
      if (c >>> 24) {
        final.pset(x + 1, y + 2, P.col(SHADOW));
        final.pset(x + 1, y + 1, c);
      }
    }

  // Beacon and signal arcs (after the outline: they are light, not solid).
  const bx = TOWER_X + 1,
    by = TOWER_TOP + 1;
  const on = t % 12 < 4;
  final.pset(bx, by, on ? BEACON[2] : BEACON[0]);
  if (on)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, -1],
    ])
      P.blend(final, bx + dx, by + dy, hex("#ff5a4e"), 0.6);
  for (let i = 0; i < 2; i++) {
    const u = (t / 12 + i / 2) % 1,
      r = 4 + u * 6,
      a = 1 - u;
    for (let y = by - 11; y <= by; y++)
      for (let x = bx - 11; x <= bx + 11; x++) {
        const d = Math.hypot(x - bx, y - by);
        if (Math.abs(d - r) > 0.6 || y > by) continue;
        const ang = Math.atan2(by - y, x - bx);
        if (ang < 0.3 || ang > Math.PI - 0.3) continue;
        if (final.get(x, y) >>> 24 && (final.get(x, y) & 0xffffff) !== 0) continue; // don't paint over the letters
        if (P.bt(x, y) < a + 0.15) P.blend(final, x, y, SIGNAL, 0.35 + 0.65 * a);
      }
  }
  return final;
}

const frames = Array.from({ length: T }, (_, t) => frame(t));
module.exports = { frames, T, DELAY, W: frames[0].w, H: frames[0].h };

if (require.main === module) {
  const fs = require("fs");
  fs.mkdirSync(OUT, { recursive: true });
  // Over a crop of the background, the way it will be seen.
  const bg = require("./background.cjs").frames;
  const onScene = (t) => {
    const s = P.crop(bg[t % bg.length], 20, 2, frames[0].w + 8, frames[0].h + 6);
    s.sprite(frames[t], 4, 3);
    return s;
  };
  fs.writeFileSync(
    path.join(OUT, "title.gif"),
    P.gif(
      Array.from({ length: T }, (_, t) => onScene(t)),
      { delay: DELAY, scale: 5 },
    ),
  );
  const items = [
    { buf: frames[0], label: "F0", scale: 5 },
    { buf: onScene(0), label: "ON SCENE 1X", scale: 1 },
    { buf: onScene(0), label: "ON SCENE 5X", scale: 5 },
    ...[6, 17, 18, 19, 23].map((t) => ({ buf: frames[t], label: "F" + t, scale: 5 })),
  ];
  P.save(P.sheet(items, { cols: 2 }), path.join(OUT, "title-sheet.png"));
  console.log("title", frames[0].w + "x" + frames[0].h);
}
