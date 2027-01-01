import { useState } from "react";
import type { RoomView } from "@signal-lost/shared";
import { socket } from "../socket";

interface Props {
  room: RoomView;
  me: string;
  onLeave: () => void;
}

const MEDALS = ["🥇", "🥈", "🥉"];

export function Results({ room, me, onLeave }: Props) {
  const [error, setError] = useState<string | null>(null);
  const ranked = [...room.players].sort((a, b) => b.score - a.score);
  const top = ranked[0]?.score ?? 0;
  const winners = ranked.filter((p) => p.score === top && top > 0);

  const outcome = room.outcome;
  const jammerName = room.players.find((p) => p.id === outcome?.jammerId)?.name;

  const again = () => socket.emit("backToLobby", (res) => setError(res.ok ? null : res.error));

  return (
    <section className="card">
      <div className="secret reveal">
        <span className="label">Transmission over</span>
        <span className="word headline">
          {winners.length === 0
            ? "No winner"
            : winners.length === 1
              ? `${winners[0]!.name} wins!`
              : "It's a tie!"}
        </span>
      </div>

      {outcome && (
        <div className={`outcome ${outcome.caught ? "caught" : "escaped"}`}>
          {!outcome.jammerId || !jammerName ? (
            <>📡 The jammer fled before the vote.</>
          ) : outcome.caught ? (
            <>
              <strong>{outcome.jammerId === me ? "You were" : `${jammerName} was`} the jammer</strong>, and got caught!
            </>
          ) : (
            <>
              <strong>{outcome.jammerId === me ? "You were" : `${jammerName} was`} the jammer</strong>, and got away
              with it! (+{outcome.points[outcome.jammerId]})
            </>
          )}
        </div>
      )}

      <ol className="results">
        {ranked.map((p) => {
          // Players with equal scores share a place.
          const place = ranked.findIndex((q) => q.score === p.score);
          return (
            <li key={p.id}>
              <span className="place">{MEDALS[place] ?? `${place + 1}.`}</span>
              <span className="name">
                {p.name}
                {p.id === me && <span className="muted"> (you)</span>}
                {p.id === outcome?.jammerId && <span className="tag jammer-tag">jammer</span>}
              </span>
              {outcome?.tally[p.id] ? (
                <span className="muted small">
                  {outcome.tally[p.id]} vote{outcome.tally[p.id] === 1 ? "" : "s"}
                </span>
              ) : null}
              {outcome?.points[p.id] ? <span className="gain">+{outcome.points[p.id]}</span> : null}
              <span className="score">{p.score}</span>
            </li>
          );
        })}
      </ol>

      {room.hostId === me ? (
        <button className="primary wide" onClick={again}>
          Back to lobby
        </button>
      ) : (
        <p className="muted center">Waiting for the host…</p>
      )}
      {error && <p className="notice">{error}</p>}

      <button className="link" onClick={onLeave}>
        Leave room
      </button>
    </section>
  );
}
