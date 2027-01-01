import { useState } from "react";
import { VOTE_MS, type RoomView } from "@signal-lost/shared";
import { socket } from "../socket";
import { Timer } from "../components/Timer";

interface Props {
  room: RoomView;
  me: string;
  onLeave: () => void;
}

export function Vote({ room, me, onLeave }: Props) {
  const vote = room.vote!;
  const [error, setError] = useState<string | null>(null);
  const others = room.players.filter((p) => p.id !== me);
  const online = room.players.filter((p) => p.connected).length;

  const cast = (id: string) => socket.emit("vote", id, (res) => setError(res.ok ? null : res.error));

  return (
    <section className="card">
      <div className="secret reveal">
        <span className="label">Final transmission</span>
        <span className="word vote-title">Who was jamming the line?</span>
        <span className="muted small">
          {room.role === "jammer"
            ? "Vote like everyone else, so you blend in."
            : "Think back to the fake signals. Catch the jammer for 3 points each."}
        </span>
      </div>
      <Timer endsAt={vote.endsAt} totalMs={VOTE_MS} />

      <ul className="vote-list">
        {others.map((p) => (
          <li key={p.id}>
            <button className={vote.mine === p.id ? "picked" : ""} onClick={() => cast(p.id)} disabled={!p.connected}>
              <span className="name">{p.name}</span>
              {vote.mine === p.id && <span className="tag host">your vote</span>}
              {vote.voted.includes(p.id) && <span className="tag">voted</span>}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted center small">
        {vote.voted.length}/{online} voted{vote.mine ? " · you can still change your vote" : ""}
      </p>
      {error && <p className="notice">{error}</p>}

      <button className="link" onClick={onLeave}>
        Leave game
      </button>
    </section>
  );
}
