import type { PlayerView } from "@signal-lost/shared";

interface Props {
  players: PlayerView[];
  me: string;
  /** Points gained this round, shown as +n. */
  gains?: Record<string, number>;
  highlight?: (p: PlayerView) => string | null;
}

export function Scoreboard({ players, me, gains = {}, highlight }: Props) {
  const ranked = [...players].sort((a, b) => b.score - a.score);
  return (
    <ul className="scoreboard">
      {ranked.map((p) => {
        const badge = highlight?.(p);
        return (
          <li key={p.id} className={p.connected ? "" : "away"}>
            <span className="name">
              {p.name}
              {p.id === me && <span className="muted"> (you)</span>}
            </span>
            {badge && <span className="tag">{badge}</span>}
            {gains[p.id] ? <span className="gain">+{gains[p.id]}</span> : null}
            <span className="score">{p.score}</span>
          </li>
        );
      })}
    </ul>
  );
}
