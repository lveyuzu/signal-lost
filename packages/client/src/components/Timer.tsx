import { useRemaining } from "../clock";

export function Timer({ endsAt, totalMs }: { endsAt: number; totalMs: number }) {
  const left = useRemaining(endsAt);
  const fraction = Math.min(1, left / totalMs);
  const seconds = Math.ceil(left / 1000);
  return (
    <div className={`timer ${seconds <= 10 ? "urgent" : ""}`}>
      <div className="timer-bar" style={{ transform: `scaleX(${fraction})` }} />
      <span className="timer-text">{seconds}s</span>
    </div>
  );
}
