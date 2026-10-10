import { useState } from "react";
import { MAX_PLAYERS, MIN_PLAYERS, type RoomView } from "@signal-lost/shared";
import { socket } from "../socket";

interface Props {
  room: RoomView;
  me: string;
  onLeave: () => void;
}

export function Lobby({ room, me, onLeave }: Props) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHost = room.hostId === me;
  const online = room.players.filter((p) => p.connected).length;
  const link = `${location.origin}${location.pathname}?room=${room.code}`;

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const start = () => socket.emit("startGame", (res) => setError(res.ok ? null : res.error));

  return (
    <section className="card">
      <div className="room-code">
        <span className="label">Room</span>
        <span className="code">{room.code}</span>
        <button onClick={copy}>{copied ? "Copied!" : "Copy invite link"}</button>
      </div>

      <h2>
        Players <span className="muted">{room.players.length}/{MAX_PLAYERS}</span>
      </h2>
      <ul className="players">
        {room.players.map((p) => (
          <li key={p.id} className={p.connected ? "" : "away"}>
            <span className="dot" aria-hidden />
            <span className="name">{p.name}</span>
            {p.id === me && <span className="tag">you</span>}
            {p.isHost && <span className="tag host">host</span>}
            {!p.connected && <span className="tag">away</span>}
          </li>
        ))}
      </ul>

      {isHost ? (
        <button className="primary wide" onClick={start} disabled={online < MIN_PLAYERS}>
          {online < MIN_PLAYERS ? `Waiting for ${MIN_PLAYERS - online} more…` : "Start game"}
        </button>
      ) : (
        <p className="muted center">Waiting for the host to start…</p>
      )}
      {error && <p className="notice">{error}</p>}

      <button className="link" onClick={onLeave}>
        Leave room
      </button>
    </section>
  );
}
