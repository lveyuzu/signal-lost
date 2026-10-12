import { useEffect, useState } from "react";

// Server time = local time + offset. Updated whenever a room view arrives,
// so countdowns are right even if the player's clock is off.
let offset = 0;

export function syncClock(serverNow: number): void {
  offset = serverNow - Date.now();
}

export function serverNow(): number {
  return Date.now() + offset;
}

/** Milliseconds left until a server timestamp, updated a few times a second. */
export function useRemaining(endsAt: number): number {
  const [left, setLeft] = useState(() => Math.max(0, endsAt - serverNow()));
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, endsAt - serverNow()));
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [endsAt]);
  return left;
}
