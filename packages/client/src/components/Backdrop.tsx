import { useEffect, useRef } from "react";
import { SkyLife } from "./skyLife";

interface SheetMeta {
  frameWidth: number;
  frameHeight: number;
  frames: number;
  cols: number;
  delayMs: number;
}

const BASE = `${import.meta.env.BASE_URL}art/`;

/** The animated pixel-art dusk scene behind the whole app. */
export function Backdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    let cancelled = false;

    (async () => {
      const meta: SheetMeta = await fetch(`${BASE}background.json`).then((r) => r.json());
      const sheet = new Image();
      sheet.src = `${BASE}background.png`;
      await sheet.decode();
      if (cancelled) return;

      canvas.width = meta.frameWidth;
      canvas.height = meta.frameHeight;
      ctx.imageSmoothingEnabled = false;

      // Paint the first frame right away; people who ask for less motion keep it still.
      ctx.drawImage(sheet, 0, 0, meta.frameWidth, meta.frameHeight, 0, 0, meta.frameWidth, meta.frameHeight);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      const start = performance.now();
      const sky = new SkyLife(meta.frameWidth, start);
      let lastFrame = 0;

      const draw = (now: number) => {
        const frame = Math.floor((now - start) / meta.delayMs) % meta.frames;
        sky.update(now);
        // Redraw on each new loop frame, and every animation frame while birds or a star are moving.
        if (frame !== lastFrame || sky.active) {
          lastFrame = frame;
          const sx = (frame % meta.cols) * meta.frameWidth;
          const sy = Math.floor(frame / meta.cols) * meta.frameHeight;
          ctx.drawImage(sheet, sx, sy, meta.frameWidth, meta.frameHeight, 0, 0, meta.frameWidth, meta.frameHeight);
          sky.draw(ctx, now);
        }
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
    })().catch((err) => console.warn("Background failed to load", err));

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={canvasRef} className="backdrop" aria-hidden />;
}
