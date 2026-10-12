import type { Signal } from "@signal-lost/shared";

export function SignalTile({ signal, size = "md" }: { signal: Signal; size?: "md" | "lg" }) {
  const cls = `signal ${size}`;
  switch (signal.kind) {
    case "emoji":
      return <div className={`${cls} emoji`}>{signal.emoji}</div>;
    case "color":
      return <div className={`${cls} color`} style={{ background: signal.color }} aria-label="color" />;
    case "number":
      return <div className={`${cls} number`}>{signal.value}</div>;
    case "line":
      return (
        <div className={`${cls} line`}>
          <svg viewBox="-4 -4 108 108" aria-label="drawing">
            <polyline points={signal.points.map(([x, y]) => `${x * 100},${y * 100}`).join(" ")} />
          </svg>
        </div>
      );
  }
}
