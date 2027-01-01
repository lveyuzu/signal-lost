import type { Signal } from "@signal-lost/shared";

interface Props {
  signal: Signal;
  size?: "md" | "lg";
  /** Marks a fake signal from the jammer (only known to the transmitter, or after the reveal). */
  jammed?: boolean;
}

export function SignalTile({ signal, size = "md", jammed }: Props) {
  const tile = <Tile signal={signal} cls={`signal ${size}`} />;
  if (!jammed) return tile;
  return (
    <div className="jammed" title="Fake signal from the jammer">
      {tile}
      <span className="jammed-badge">⚡ fake</span>
    </div>
  );
}

function Tile({ signal, cls }: { signal: Signal; cls: string }) {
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
