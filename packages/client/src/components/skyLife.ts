// Birds and shooting stars drawn over the looping background on their own clock,
// so they show up now and then instead of on every loop. Ported from art/background.cjs.

type Ctx = CanvasRenderingContext2D;

// 5x3 flap cycle: wings up, level, down, level.
const BIRD_FRAMES = [
  ["X...X", ".X.X.", "..X.."],
  [".....", "XX.XX", "..X.."],
  [".....", ".XXX.", "X...X"],
  [".....", "XX.XX", "..X.."],
];
const BIRD_COLOR = "#2a1634";
const FLOCK = [
  [0, 0],
  [6, 3],
  [6, -3],
  [12, 6],
  [13, -5],
] as const;
const BIRD_SPEED = 12; // px per second: a real bird's pace at this scene's scale

const STAR_MS = 500;

interface Flock {
  start: number;
  y: number;
  dir: 1 | -1;
}
interface Star {
  start: number;
  x: number;
  y: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class SkyLife {
  private flock: Flock | null = null;
  private star: Star | null = null;
  private nextFlock: number;
  private nextStar: number;

  constructor(
    private width: number,
    now: number,
  ) {
    this.nextFlock = now + rand(3_000, 12_000);
    this.nextStar = now + rand(8_000, 20_000);
  }

  /** Whether anything is moving right now (so the canvas needs redrawing). */
  get active(): boolean {
    return this.flock !== null || this.star !== null;
  }

  update(now: number): void {
    if (!this.flock && now >= this.nextFlock) {
      this.flock = { start: now, y: rand(26, 58), dir: Math.random() < 0.7 ? -1 : 1 };
    }
    if (this.flock && this.flockDone(now)) {
      this.flock = null;
      this.nextFlock = now + rand(20_000, 45_000);
    }
    if (!this.star && now >= this.nextStar) {
      this.star = { start: now, x: rand(110, this.width - 20), y: rand(6, 30) };
    }
    if (this.star && now - this.star.start > STAR_MS) {
      this.star = null;
      this.nextStar = now + rand(15_000, 40_000);
    }
  }

  draw(ctx: Ctx, now: number): void {
    if (this.flock) this.drawFlock(ctx, now, this.flock);
    if (this.star) this.drawStar(ctx, (now - this.star.start) / STAR_MS, this.star);
  }

  private flockX(now: number, f: Flock): number {
    const s = (now - f.start) / 1000;
    return f.dir < 0 ? this.width + 15 - s * BIRD_SPEED : -30 + s * BIRD_SPEED;
  }

  private flockDone(now: number): boolean {
    const x = this.flockX(now, this.flock!);
    return x < -30 || x > this.width + 30;
  }

  private drawFlock(ctx: Ctx, now: number, f: Flock): void {
    const s = (now - f.start) / 1000,
      x0 = this.flockX(now, f);
    ctx.fillStyle = BIRD_COLOR;
    FLOCK.forEach(([dx, dy], i) => {
      const x = Math.round(x0 - f.dir * dx),
        y = Math.round(f.y + dy + Math.sin(s * 3 + i) * 0.8);
      const frame = BIRD_FRAMES[Math.floor(s * 7 + i * 1.3) % 4]!;
      frame.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) if (row[rx] === "X") ctx.fillRect(x + rx - 2, y + ry - 1, 1, 1);
      });
    });
  }

  private drawStar(ctx: Ctx, t: number, s: Star): void {
    const hx = s.x - t * 46,
      hy = s.y + t * 18,
      len = 10;
    for (let k = 0; k < len; k++) {
      ctx.globalAlpha = (1 - k / len) * (1 - t * 0.6);
      ctx.fillStyle = "#fff4dc";
      ctx.fillRect(Math.round(hx + k * 2.5), Math.round(hy - k), 1, 1);
    }
    ctx.globalAlpha = 1;
  }
}
