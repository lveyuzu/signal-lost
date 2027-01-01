// Signal Lost: animated dusk background, drawn entirely in code.
// Usage: node art/background.cjs   (writes art/preview/*)
const path = require("path");
const P = require(process.env.CODIXEL || path.join(process.env.HOME, ".claude/skills/codixel/core/pixel.js"));

const W = 320,
  H = 180,
  T = 48,
  DELAY = 100;
const OUT = path.join(__dirname, "preview");
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

// ---- Palette -------------------------------------------------------------
const SKY = ["#f9d48a", "#f5a962", "#e97f5a", "#c8566b", "#8f3f7c", "#5e3577", "#3d2a63", "#241a45"].map(hex); // horizon -> top
const SUN = ["#ffd98a", "#ffe9a8", "#fff5cf"].map(hex);
const CLOUD = ["#4e2d66", "#7a3f78", "#b85676", "#ee8e74", "#ffc896"].map(hex);
const FAR = hex("#9a4c77"),
  MID = hex("#633263"),
  NEAR = ["#1e1230", "#2a1838", "#351d42"].map(hex);
const RIM_FAR = hex("#c8667a"),
  RIM_MID = hex("#a24d6e"),
  RIM_NEAR = hex("#8a3f63");
const PINE_MID = hex("#552a58"),
  PINE_NEAR = hex("#170d24"),
  RIM_PINE = hex("#7e3a62");
const STEEL = ["#1a1026", "#2e1b3c", "#c0606e"].map(hex); // shadow, body, lit edge (sun is to the right)
const WOOD = ["#24142e", "#321c3c", "#43264a"].map(hex);
const ROOF = ["#1c1028", "#2c1934", "#8c4262"].map(hex);
const WARM = ["#ff9d3c", "#ffc160", "#ffe49a"].map(hex);
const MINT = hex("#5cf2c8"),
  BEACON = ["#7a1e2e", "#ff5a4e", "#ffb09a"].map(hex);
const SMOKE = hex("#d2abc6");
const MOUNT = hex("#d08a8c"),
  MOUNT_SNOW = hex("#eeb4a0");
const WATER = ["#c06a7e", "#8a4775", "#5a2f62"].map(hex); // near the far shore -> close to us
const GLINT = ["#ffd98a", "#fff5cf"].map(hex);
const DIRT = ["#3a2040", "#4d2a4c", "#6a3a55"].map(hex);
const FENCE = ["#2a1838", "#8a4262"].map(hex);
const LOG = ["#3b2030", "#6e3b3e", "#b0645a"].map(hex);
const FLOWERS = ["#ff8fa3", "#ffc877", "#c9a0ff", "#ffe9a8"].map(hex);
const BIRD = hex("#2a1634");
const GRASS = ["#140b22", "#22132f", "#33193f", "#4a2350"].map(hex);

const SUN_X = 232,
  SUN_Y = 116,
  SUN_R = 19;
const HORIZON = 112;
const LAKE_Y = 141;

// ---- Terrain profiles (y of the top edge at column x) ----------------------
const farY = (x) => 116 + (P.fbm(x * 0.018, 3.1, 3, 11) - 0.5) * 22;
const midY = (x) =>
  133 +
  (P.fbm(x * 0.012, 7.7, 3, 23) - 0.5) * 26 -
  Math.max(0, 1 - Math.abs(x - 300) / 60) * 6 +
  7 * Math.exp(-(((x - 200) / 45) ** 2));
// Near ground: a hill on the left for the tower, a gentle rise on the right for the cabin.
const nearY = (x) =>
  160 -
  34 * Math.exp(-(((x - 62) / 46) ** 2)) -
  9 * Math.exp(-(((x - 178) / 34) ** 2)) +
  (P.fbm(x * 0.05, 1.3, 2, 31) - 0.5) * 3;

const TOWER_X = 62,
  TOWER_BASE = Math.round(nearY(62)),
  TOWER_TOP = TOWER_BASE - 62;
const CABIN_X = 190,
  CABIN_BASE = Math.round(nearY(190)) + 1;
const LANTERN = [166, CABIN_BASE - 7];

// ---- Static layers -----------------------------------------------------------
function drawSky() {
  const b = new P.Buf(W, H);
  const pal = SKY.map(P.col);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // Warm colors squeezed toward the horizon, a little warmer around the sun.
      const d = Math.hypot((x - SUN_X) / 1.8, y - SUN_Y);
      const v = Math.pow(P.clamp(1 - y / HORIZON), 0.75) - P.clamp(1 - d / 150) * 0.12;
      b.pset(x, y, pal[P.band(P.clamp(v), pal.length, x, y, 0.35)]);
    }
  // Sun with two faint halo rings blended into the sky.
  for (const [r, a] of [
    [SUN_R + 14, 0.12],
    [SUN_R + 6, 0.22],
  ])
    for (let y = SUN_Y - r; y <= SUN_Y + r; y++)
      for (let x = SUN_X - r; x <= SUN_X + r; x++)
        if (Math.hypot(x - SUN_X, y - SUN_Y) <= r) P.blend(b, x, y, SUN[0], a);
  for (let y = SUN_Y - SUN_R; y <= SUN_Y + SUN_R; y++)
    for (let x = SUN_X - SUN_R; x <= SUN_X + SUN_R; x++) {
      const d = Math.hypot(x - SUN_X, y - SUN_Y) / SUN_R;
      if (d <= 1) b.pset(x, y, P.col(SUN[P.band(1 - d * d, 3, x, y, 0.4)]));
    }
  // Distant mountains in haze: ridged noise, with a faint sunlit crest.
  for (let x = 0; x < W; x++) {
    const n = P.fbm(x * 0.011, 9.3, 4, 51),
      ridge = 1 - Math.abs(2 * n - 1);
    const gap = 1 - 0.85 * Math.exp(-(((x - SUN_X) / 45) ** 2));
    const top = Math.round(114 - (ridge * 14 + P.fbm(x * 0.04, 2.2, 2, 52) * 3) * gap);
    for (let y = top; y < H; y++) b.pset(x, y, P.col(y <= top + 1 && ridge > 0.62 ? MOUNT_SNOW : MOUNT));
  }
  return b;
}

function drawLand() {
  const b = new P.Buf(W, H);
  // Far hills: hazy, backlit, with a warm rim on top.
  for (let x = 0; x < W; x++) {
    const top = Math.round(farY(x));
    for (let y = top; y < H; y++) b.pset(x, y, y === top ? RIM_FAR : FAR);
  }
  // Pines along the middle ridge, in loose clumps.
  const r = P.rng(5);
  for (let x = 2; x < W; x += 3 + r() * 7) {
    if ((x > 132 && x < 168) || r() < 0.2) continue; // gaps, so the ridge breathes
    const h = 8 + r() * 11;
    pine(b, x, midY(x) + 2, h, P.col(PINE_MID), P.col(RIM_MID), r);
  }
  for (let x = 0; x < W; x++) {
    const top = Math.round(midY(x));
    for (let y = top; y < H; y++) b.pset(x, y, y === top ? RIM_MID : MID);
  }
  // Near ground: dark, with soft wide tone changes and a rim where it meets the sky glow.
  const near = NEAR.map(P.col);
  for (let x = 0; x < W; x++) {
    const top = Math.round(nearY(x));
    for (let y = top; y < H; y++) {
      if (y === top) {
        b.pset(x, y, RIM_NEAR);
        continue;
      }
      const v = 0.62 - (y - top) / 45 + (P.fbm(x * 0.025, y * 0.04, 2, 41) - 0.5) * 0.35;
      b.pset(x, y, near[P.band(P.clamp(v), near.length, x, y, 0.3)]);
    }
  }
  drawTower(b);
  return b;
}

/** Everything standing in front of the lake: cabin, yard, near pines, flowers. */
function drawFront() {
  const b = new P.Buf(W, H);
  drawPath(b);
  drawCabin(b);
  drawYard(b);
  const rn = P.rng(17);
  for (const [x, h] of [
    [246, 30],
    [258, 40],
    [272, 26],
    [300, 46],
    [314, 34],
    [8, 24],
  ]) {
    pine(b, x, nearY(x) + 4, h, P.col(PINE_NEAR), P.col(RIM_PINE), rn);
  }
  drawFlowers(b);
  return b;
}

function drawPath(b) {
  // A worn dirt path from the door down toward the bottom-left, widening as it comes closer.
  const dirt = DIRT.map(P.col),
    doorX = CABIN_X - 13 + 6;
  for (let y = CABIN_BASE; y < H; y++) {
    const u = (y - CABIN_BASE) / (H - CABIN_BASE);
    const cx = doorX - u * u * 60 + Math.sin(u * 5) * 4,
      hw = 2 + u * 9;
    for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
      const e = Math.abs(x - cx) / hw;
      if (e > 1 || y < Math.round(nearY(x)) + 1) continue;
      const v = 0.75 - e * 0.5 - u * 0.35 + (P.fbm(x * 0.2, y * 0.2, 2, 61) - 0.5) * 0.3;
      if (e > 0.8 && P.bt(x, y) > (1 - e) * 5) continue; // soft, grassy edges
      b.pset(x, y, dirt[P.band(P.clamp(v), 3, x, y, 0.3)]);
    }
  }
}

function drawYard(b) {
  const [post, lit] = FENCE.map(P.col);
  // Fence running right from the cabin, following the ground.
  for (let x = CABIN_X + 16; x <= CABIN_X + 46; x++) {
    const g = Math.round(nearY(x)) + 2;
    if ((x - CABIN_X) % 5 === 1) for (let y = g - 6; y <= g; y++) b.pset(x, y, y === g - 6 ? lit : post);
    b.pset(x, g - 5, post);
    b.pset(x, g - 2, post);
  }
  // Woodpile against the right wall: log ends catch the sunset.
  const logs = LOG.map(P.col),
    wx = CABIN_X + 14,
    wy = CABIN_BASE - 1;
  for (const [dx, dy] of [
    [0, 0],
    [3, 0],
    [6, 0],
    [1.5, -3],
    [4.5, -3],
    [3, -6],
  ]) {
    const cx = wx + dx,
      cy = wy + dy;
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        if (Math.abs(x) + Math.abs(y) === 2) continue;
        b.pset(cx + x, cy + y, x === 1 || y === -1 ? logs[2] : x === 0 && y === 0 ? logs[1] : logs[0]);
      }
  }
  // Lantern post by the path; the flame is drawn per frame.
  const lx = LANTERN[0],
    ly = LANTERN[1];
  for (let y = ly + 2; y <= Math.round(nearY(lx)) + 2; y++) b.pset(lx, y, post);
  b.pset(lx + 1, ly + 2, post);
  b.pset(lx + 2, ly + 2, post);
  b.rect(lx + 1, ly - 1, lx + 4, ly + 2, post);
}

function drawFlowers(b) {
  const r = P.rng(91);
  // Patches: beside the path, along the fence, and on the tower hill.
  const patches = [
    [150, 168, 0],
    [176, 176, 1],
    [214, 160, 3],
    [40, 150, 2],
    [98, 162, 0],
    [128, 174, 1],
  ];
  for (const [px, py, ci] of patches)
    for (let i = 0; i < 9; i++) {
      const x = Math.round(px + (r() - 0.5) * 14),
        top = Math.round(nearY(x));
      const y = Math.max(top + 3, Math.round(py + (r() - 0.5) * 6));
      if (y >= H) continue;
      if (Math.abs(x - CABIN_X) < 20 && y < CABIN_BASE + 4) continue;
      const c = FLOWERS[r() < 0.75 ? ci : Math.floor(r() * FLOWERS.length)];
      const depth = P.clamp((y - top) / 30); // further down the hill = closer = brighter
      const col = P.col(P.mix(c, hex("#2a1838"), 0.55 - depth * 0.4));
      b.pset(x, y - 1, P.col(hex("#2a1838")));
      b.pset(x, y - 2, col);
      if (r() < 0.4) b.pset(x + 1, y - 2, col);
    }
}

/** A tiered pine silhouette, lit on its right edge by the sunset. */
function pine(b, cx, base, h, body, rim, r) {
  const top = Math.round(base - h),
    tiers = 3 + Math.floor(h / 7),
    tierH = (base - 2 - top) / tiers;
  const rx = h * 0.34;
  for (let y = top; y <= base; y++) {
    if (y > base - 2) {
      b.pset(cx, y, body);
      continue;
    } // trunk
    const k = (y - top) / (base - 2 - top),
      f = ((y - top) / tierH) % 1;
    const hw = Math.max(0, rx * (0.25 + 0.75 * k) * (0.45 + 0.55 * f) + (r() - 0.5) * 0.6);
    const x0 = Math.round(cx - hw),
      x1 = Math.round(cx + hw);
    for (let x = x0; x <= x1; x++) b.pset(x, y, x === x1 && hw > 0.8 ? rim : body);
  }
}

function drawTower(b) {
  const [shade, body, lit] = STEEL.map(P.col);
  const baseHalf = 8,
    topHalf = 1.5,
    top = TOWER_TOP + 6;
  const legX = (side, y) => TOWER_X + side * P.lerp(topHalf, baseHalf, (y - top) / (TOWER_BASE - top));
  // Legs: the right leg catches the sunset.
  for (let y = top; y <= TOWER_BASE; y++) {
    b.pset(Math.round(legX(-1, y)), y, body);
    b.pset(Math.round(legX(1, y)), y, lit);
  }
  // Cross bracing: X shapes between horizontal struts.
  const levels = [top, top + 9, top + 19, top + 31, top + 45, TOWER_BASE];
  for (let i = 0; i < levels.length - 1; i++) {
    const y0 = levels[i],
      y1 = levels[i + 1];
    const xl0 = Math.round(legX(-1, y0)),
      xr0 = Math.round(legX(1, y0)),
      xl1 = Math.round(legX(-1, y1)),
      xr1 = Math.round(legX(1, y1));
    b.line(xl0, y0, xr0, y0, body);
    const m = new Uint8Array(W * H);
    const mark = (x0, y0_, x1, y1_) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1_ - y0_));
      for (let k = 0; k <= n; k++)
        m[Math.round(y0_ + ((y1_ - y0_) * k) / n) * W + Math.round(x0 + ((x1 - x0) * k) / n)] = 1;
    };
    mark(xl0, y0, xr1, y1);
    mark(xr0, y0, xl1, y1);
    const clean = P.pixelPerfect(m, W, H);
    for (let k = 0; k < clean.length; k++) if (clean[k]) b.put(k, shade);
  }
  // Guy-wires anchored down the hill on both sides.
  const wire = P.col(hex("#3a2246"));
  for (const gx of [TOWER_X - 30, TOWER_X + 32]) {
    const ay = top + 18,
      gy = Math.round(nearY(gx));
    const m = new Uint8Array(W * H),
      n = Math.max(Math.abs(gx - TOWER_X), gy - ay);
    for (let k = 0; k <= n; k++)
      m[Math.round(ay + ((gy - ay) * k) / n) * W + Math.round(TOWER_X + ((gx - TOWER_X) * k) / n)] = 1;
    const clean = P.pixelPerfect(m, W, H);
    for (let k = 0; k < clean.length; k++)
      if (clean[k] && !(b.px[k] >>> 24 && (b.px[k] & 0xffffff) === (lit & 0xffffff))) b.put(k, wire);
  }
  // Mast and dish.
  for (let y = TOWER_TOP; y < top; y++) b.pset(TOWER_X, y, body);
  b.pset(TOWER_X + 1, TOWER_TOP + 3, lit);
  // Dipole crossbars near the top.
  for (const [y, half] of [
    [top - 3, 3],
    [top + 2, 4],
  ]) {
    for (let x = TOWER_X - half; x <= TOWER_X + half; x++) b.pset(x, y, x > TOWER_X ? lit : body);
    b.pset(TOWER_X - half, y + 1, body);
    b.pset(TOWER_X + half, y + 1, lit);
  }
}

function drawCabin(b) {
  const x0 = CABIN_X - 13,
    x1 = CABIN_X + 13,
    wallTop = CABIN_BASE - 13;
  const wood = WOOD.map(P.col),
    [rs, rb, rl] = ROOF.map(P.col);
  // Walls with plank lines, darker toward the bottom.
  for (let y = wallTop; y < CABIN_BASE; y++)
    for (let x = x0; x < x1; x++) {
      const plank = (y - wallTop) % 3 === 2;
      const v = plank ? 0 : x > CABIN_X + 6 ? 2 : 1;
      b.pset(x, y, wood[v]);
    }
  // Roof overhanging the walls, lit along the right slope.
  const peak = wallTop - 11;
  for (let y = peak; y <= wallTop; y++) {
    const k = (y - peak) / (wallTop - peak),
      half = 2 + k * 15;
    for (let x = Math.round(CABIN_X - half); x <= Math.round(CABIN_X + half); x++) {
      const edgeR = x >= Math.round(CABIN_X + half) - 0,
        edgeTop = y === peak;
      b.pset(x, y, edgeR || edgeTop ? rl : y === wallTop ? rs : rb);
    }
  }
  // Chimney.
  b.rect(CABIN_X + 6, peak + 1, CABIN_X + 10, peak + 7, rb);
  b.rect(CABIN_X + 5, peak, CABIN_X + 11, peak + 1, rs);
  for (let y = peak; y < peak + 7; y++) b.pset(CABIN_X + 10, y, rl);
  // Door (left) and window (right) frames; the glow is drawn per frame.
  b.rect(x0 + 4, CABIN_BASE - 9, x0 + 9, CABIN_BASE, wood[0]);
  b.rect(CABIN_X + 1, wallTop + 3, CABIN_X + 10, wallTop + 10, wood[0]);
}

// ---- Per-frame pieces --------------------------------------------------------
const STARS = (() => {
  const r = P.rng(77),
    s = [];
  while (s.length < 46) {
    const x = Math.floor(r() * W),
      y = Math.floor(r() * 62);
    if (Math.hypot(x - SUN_X, y - SUN_Y) < 80) continue;
    s.push({ x, y, ph: r(), big: r() < 0.15, f: 1 + Math.floor(r() * 2) });
  }
  return s;
})();

function drawStars(b, t) {
  for (const s of STARS) {
    const fade = P.clamp((64 - s.y) / 40); // stars fade out as the sky warms
    const tw = 0.5 + 0.5 * Math.sin(((t / T) * s.f + s.ph) * Math.PI * 2);
    const a = fade * (0.35 + 0.65 * tw);
    P.blend(b, s.x, s.y, [255, 240, 220], a);
    if (s.big && tw > 0.7)
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        P.blend(b, s.x + dx, s.y + dy, [255, 220, 200], a * 0.35);
  }
}

function drawWindow(b, t) {
  const wallTop = CABIN_BASE - 13;
  const flick = 0.5 + 0.25 * Math.sin((t / T) * Math.PI * 2 * 3) + 0.25 * Math.sin((t / T) * Math.PI * 2 * 5 + 1);
  const warm = WARM.map(P.col);
  for (let y = wallTop + 4; y < wallTop + 9; y++)
    for (let x = CABIN_X + 2; x < CABIN_X + 9; x++) {
      if (x === CABIN_X + 5 || y === wallTop + 6) continue; // mullions
      const d = Math.hypot(x - (CABIN_X + 4), y - (wallTop + 7)) / 5;
      b.pset(x, y, warm[P.band(P.clamp(1 - d + flick * 0.25), 3, x, y, 0.4)]);
    }
  // Light spilling out onto the grass below the window and from the door gap.
  for (let y = CABIN_BASE; y < CABIN_BASE + 7; y++)
    for (let x = CABIN_X - 12; x < CABIN_X + 24; x++) {
      const dx = (x - (CABIN_X + 5)) / 16,
        dy = (y - CABIN_BASE) / 7;
      const a = P.clamp(1 - dx * dx - dy * dy) * (0.3 + flick * 0.1);
      if (P.bt(x, y) < a) P.blend(b, x, y, WARM[0], 0.16);
    }
  const doorX = CABIN_X - 13 + 8;
  for (let y = CABIN_BASE - 8; y < CABIN_BASE; y++) b.pset(doorX, y, warm[0]);
}

function drawSmoke(b, t) {
  const cx = CABIN_X + 8,
    gy = CABIN_BASE - 13 - 11,
    Hs = 40;
  const alpha = [0.1, 0.2, 0.34, 0.5];
  for (let y = gy - Hs; y < gy; y++) {
    const h = (gy - y) / Hs;
    const lean = -h * h * 16; // a light breeze blowing left
    const hw = 1.2 + h * 8;
    for (let x = Math.floor(cx + lean - hw - 4); x <= Math.ceil(cx + lean + hw + 4); x++) {
      const dx = (x - cx - lean) / hw;
      const nz = P.loopNoise(x * 0.14, y * 0.1, t, T, -0.028, 3, 5); // rises ~0.3 px/frame
      const v = 0.75 - h * 0.75 - dx * dx * 0.7 + (nz - 0.5) * 1.3 * (0.05 + h);
      if (v <= 0.02) continue;
      const k = P.ditherIndex(P.clamp(v * 1.4), alpha.length, x, y, 0.5);
      P.blend(b, x, y, SMOKE, alpha[k]);
    }
  }
}

function drawLake(b, t) {
  const top = (x) => Math.round(nearY(x));
  P.reflect(b, {
    y0: LAKE_Y,
    y1: 165,
    t,
    T,
    cols: WATER,
    keep: 0.62,
    falloff: 0.02,
    squash: 1.5,
    sp: -0.35,
    mask: (x, y) => y < top(x),
  });
  // Shoreline glow and a shimmering column of sunlight.
  for (let x = 0; x < W; x++) if (top(x) > LAKE_Y + 1) P.blend(b, x, LAKE_Y, GLINT[0], 0.35);
  for (let y = LAKE_Y + 1; y < 165; y++) {
    const d = y - LAKE_Y,
      hw = 3 + d * 0.9;
    for (let x = Math.floor(SUN_X - hw); x <= SUN_X + hw; x++) {
      if (y >= top(x)) continue;
      const e = Math.abs(x - SUN_X) / hw;
      const n = P.loopNoise(x * 0.35, d * 1.6, t, T, -0.12, 2, 71); // short horizontal glints
      if (n > 0.54 + e * 0.2) P.blend(b, x, y, GLINT[e < 0.4 && n > 0.62 ? 1 : 0], 0.9 - e * 0.5);
    }
  }
  // Faint horizontal ripple lines catching the sky, moving slowly.
  for (let y = LAKE_Y + 2; y < 165; y += 2)
    for (let x = 0; x < W; x++) {
      if (y >= top(x)) continue;
      const n = P.loopNoise(x * 0.09, y * 0.8, t, T, -0.05, 2, 83);
      if (n > 0.66) P.blend(b, x, y, SKY[2], 0.4);
    }
}

function drawLantern(b, t) {
  const [lx, ly] = LANTERN;
  const f = 0.5 + 0.3 * Math.sin((t / T) * Math.PI * 2 * 4) + 0.2 * Math.sin((t / T) * Math.PI * 2 * 7 + 2);
  for (let y = ly - 6; y <= ly + 7; y++)
    for (let x = lx - 4; x <= lx + 9; x++) {
      const d = Math.hypot(x - (lx + 2.5), y - (ly + 0.5));
      if (d > 1.5 && d < 7) P.blend(b, x, y, WARM[0], (1 - d / 7) * (0.28 + f * 0.12));
    }
  b.pset(lx + 2, ly, P.col(WARM[f > 0.6 ? 2 : 1]));
  b.pset(lx + 2, ly + 1, P.col(WARM[1]));
  b.pset(lx + 3, ly, P.col(WARM[1]));
  b.pset(lx + 3, ly + 1, P.col(WARM[0]));
}

function drawSignal(b, t) {
  const bx = TOWER_X,
    by = TOWER_TOP;
  // Three rings expanding from the beacon, evenly staggered, so the loop is seamless.
  for (let i = 0; i < 3; i++) {
    const u = (t / T + i / 3) % 1,
      r = 3 + P.ease.quad(u) * 64,
      a = (1 - u) * 0.85;
    for (let y = Math.floor(by - r - 2); y <= by + r + 2; y++)
      for (let x = Math.floor(bx - r - 2); x <= bx + r + 2; x++) {
        const d = Math.hypot(x - bx, (y - by) * 1.15);
        if (Math.abs(d - r) > 0.8) continue;
        const ang = Math.atan2(y - by, x - bx);
        if (ang > 0.35 && ang < Math.PI - 0.35) continue; // only the upper arcs, like radio waves
        if (P.bt(x, y) < a) P.blend(b, x, y, MINT, 0.55 + 0.45 * (1 - u));
      }
  }
  // A small warning lamp halfway up, blinking out of step with the beacon.
  const midOn = (t + 12) % 24 < 4,
    mx = TOWER_X + 4,
    my = TOWER_TOP + 34;
  b.pset(mx, my, P.col(midOn ? BEACON[2] : BEACON[0]));
  if (midOn)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      P.blend(b, mx + dx, my + dy, BEACON[1], 0.5);
  // Beacon: blinks twice per loop with a soft glow.
  const on = t % 24 < 6;
  const [dim, red, hot] = BEACON.map(P.col);
  b.pset(bx, by - 1, on ? hot : dim);
  b.pset(bx - 1, by - 1, on ? red : dim);
  b.pset(bx + 1, by - 1, on ? red : dim);
  b.pset(bx, by - 2, on ? red : dim);
  if (on)
    for (let y = by - 6; y <= by + 4; y++)
      for (let x = bx - 5; x <= bx + 5; x++) {
        const d = Math.hypot(x - bx, y - (by - 1));
        if (d > 1 && d < 6) P.blend(b, x, y, BEACON[1], (1 - d / 6) * 0.7);
      }
}

const FLIES = Array.from({ length: 11 }, (_, i) => {
  const r = P.rng(300 + i);
  return {
    x: 110 + r() * 200,
    y: 146 + r() * 26,
    ax: 3 + r() * 6,
    ay: 2 + r() * 3,
    fx: 1 + Math.floor(r() * 2),
    fy: 1 + Math.floor(r() * 2),
    ph: r(),
    blink: r(),
  };
});

function drawFireflies(b, t) {
  for (const f of FLIES) {
    const u = t / T;
    const x = Math.round(f.x + Math.sin((u * f.fx + f.ph) * Math.PI * 2) * f.ax);
    const y = Math.round(f.y + Math.sin((u * f.fy + f.ph * 2) * Math.PI * 2) * f.ay);
    const glow = 0.5 + 0.5 * Math.sin((u * 2 + f.blink) * Math.PI * 2);
    if (glow < 0.25) continue;
    P.blend(b, x, y, WARM[2], 0.5 + glow * 0.5);
    if (glow > 0.7)
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        P.blend(b, x + dx, y + dy, WARM[0], 0.3);
  }
}

// ---- Render ------------------------------------------------------------------
const sky = drawSky(),
  land = drawLand(),
  front = drawFront();
const frames = [];
for (let t = 0; t < T; t++) {
  const f = new P.Buf(W, H);
  f.sprite(sky, 0, 0);
  drawStars(f, t);
  P.clouds(f, { base: 66, h: 14, cols: CLOUD, t, T, seed: 12, drift: 0.12, amount: 0.9, sun: [0.55, 0.85] });
  P.clouds(f, { base: 92, h: 7, cols: CLOUD, t, T, seed: 44, drift: 0.2, amount: 0.75, sun: [0.55, 0.85] });
  f.sprite(land, 0, 0);
  drawLake(f, t);
  drawSmoke(f, t);
  f.sprite(front, 0, 0);
  drawWindow(f, t);
  drawLantern(f, t);
  drawSignal(f, t);
  P.grass(f, {
    x0: 0,
    x1: W,
    count: 420,
    ground: (x) => Math.round(nearY(x)) + 1,
    hmin: 1,
    hmax: 4,
    cols: GRASS,
    t,
    T,
    freq: 1,
    sway: 1,
    seed: 8,
    density: (x) => (Math.abs(x - CABIN_X) < 16 || Math.abs(x - TOWER_X) < 10 ? 0 : 1),
  });
  drawFireflies(f, t);
  frames.push(f);
}

module.exports = { frames, W, H, T, DELAY };

if (require.main === module) {
  const fs = require("fs");
  fs.mkdirSync(OUT, { recursive: true });
  P.save(frames[0], path.join(OUT, "background-1x.png"));
  P.save(frames[0].scaled(4), path.join(OUT, "background-4x.png"));
  fs.writeFileSync(path.join(OUT, "background.gif"), P.gif(frames, { delay: DELAY, scale: 3 }));
  const pick = [0, 1, 2, 3, 12, 24, 36, 47];
  P.save(
    P.sheet(
      pick.map((i) => ({ buf: frames[i], label: `F${i}`, scale: 2 })),
      { cols: 4 },
    ),
    path.join(OUT, "background-sheet.png"),
  );
  console.log("wrote", OUT);
}

// ---- Free-running overlays (not part of the loop; the client animates these on its own clock) ----
// Bird flap cycle, 5x3 pixels: wings up, level, down, level.
const BIRD_FRAMES = [
  ["X...X", ".X.X.", "..X.."],
  [".....", "XX.XX", "..X.."],
  [".....", ".XXX.", "X...X"],
  [".....", "XX.XX", "..X.."],
];

function drawBird(b, x, y, frame) {
  BIRD_FRAMES[frame % 4].forEach((row, dy) =>
    [...row].forEach((ch, dx) => ch === "X" && b.pset(Math.round(x) + dx - 2, Math.round(y) + dy - 1, P.col(BIRD))),
  );
}

/** A loose V of birds flying left at about 12 px/s, flapping out of step. */
function drawFlock(b, elapsed, startX, y) {
  const V = [
    [0, 0],
    [6, 3],
    [6, -3],
    [12, 6],
    [13, -5],
  ];
  V.forEach(([dx, dy], i) => {
    const bob = Math.sin(elapsed * 3 + i) * 0.8;
    drawBird(b, startX - elapsed * 12 + dx, y + dy + bob, Math.floor(elapsed * 7 + i * 1.3));
  });
}

/** A shooting star streaking down-left for half a second, t in 0..1. */
function drawShootingStar(b, x0, y0, t) {
  const hx = x0 - t * 46,
    hy = y0 + t * 18,
    len = 10;
  for (let k = 0; k < len; k++) {
    const a = (1 - k / len) * (1 - t * 0.6);
    P.blend(b, hx + k * 2.5, hy - k * 1, [255, 244, 220], a);
  }
}

module.exports.overlays = { drawFlock, drawShootingStar, BIRD_FRAMES, BIRD };

if (require.main === module) {
  // Longer preview: three loops with the birds and a shooting star on top.
  const long = [];
  for (let i = 0; i < T * 3; i++) {
    const f = new P.Buf(W, H);
    f.sprite(frames[i % T], 0, 0);
    drawFlock(f, (i * DELAY) / 1000, 335, 44);
    if (i >= 70 && i < 75) drawShootingStar(f, 150, 14, (i - 70) / 5);
    long.push(f);
  }
  require("fs").writeFileSync(path.join(OUT, "background.gif"), P.gif(long, { delay: DELAY, scale: 2 }));
  P.save(
    P.sheet(
      [60, 70, 72, 74, 100, 143].map((i) => ({ buf: long[i], label: `F${i}`, scale: 2 })),
      { cols: 3 },
    ),
    path.join(OUT, "background-sheet.png"),
  );
  P.save(long[72].scaled(4), path.join(OUT, "background-4x.png"));
  console.log("wrote long preview");
}
