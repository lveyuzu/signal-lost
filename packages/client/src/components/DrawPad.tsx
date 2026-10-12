import { useRef, useState, type PointerEvent } from "react";
import { MAX_LINE_POINTS } from "@signal-lost/shared";

type Point = [number, number];

/** A single-stroke drawing pad. Reports points normalized to 0..1. */
export function DrawPad({ onChange }: { onChange: (points: Point[]) => void }) {
  const [points, setPoints] = useState<Point[]>([]);
  const drawing = useRef(false);
  const ref = useRef<SVGSVGElement>(null);

  const at = (e: PointerEvent): Point => {
    const box = ref.current!.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return [clamp((e.clientX - box.left) / box.width), clamp((e.clientY - box.top) / box.height)];
  };

  const update = (next: Point[]) => {
    setPoints(next);
    onChange(next.length >= 2 ? downsample(next) : []);
  };

  const down = (e: PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    update([at(e)]);
  };

  const move = (e: PointerEvent) => {
    if (!drawing.current) return;
    const p = at(e);
    const last = points[points.length - 1];
    // Skip points that barely moved, to keep the line small.
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.01) return;
    update([...points, p]);
  };

  return (
    <div className="drawpad">
      <svg
        ref={ref}
        viewBox="0 0 100 100"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
      >
        <polyline points={points.map(([x, y]) => `${x * 100},${y * 100}`).join(" ")} />
      </svg>
      <div className="drawpad-hint">
        {points.length < 2 ? "Draw one continuous line" : <button onClick={() => update([])}>Clear</button>}
      </div>
    </div>
  );
}

function downsample(points: Point[]): Point[] {
  if (points.length <= MAX_LINE_POINTS) return points;
  const step = (points.length - 1) / (MAX_LINE_POINTS - 1);
  return Array.from({ length: MAX_LINE_POINTS }, (_, i) => points[Math.round(i * step)]!);
}
