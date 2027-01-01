import { useState } from "react";
import {
  CATCH_POINTS,
  ESCAPE_POINTS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROUND_MS,
  SIGNALS_PER_ROUND,
  type RoomView,
} from "@signal-lost/shared";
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
        Players{" "}
        <span className="muted">
          {room.players.length}/{MAX_PLAYERS}
        </span>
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

      <details className="how-to" open>
        <summary>How to play</summary>
        <ol>
          <li>
            Each round one player is the <strong>transmitter</strong>: they see a secret word and get{" "}
            {SIGNALS_PER_ROUND} signals (an emoji, a color, a number or a drawn line) and {ROUND_MS / 1000} seconds.
          </li>
          <li>Everyone else sees the category and races to guess the word. Faster guesses score more.</li>
          <li>
            One of you is secretly the <strong>jammer</strong>, who can slip one fake signal into each round.
          </li>
          <li>
            After the last round, vote on who the jammer was: catch them for {CATCH_POINTS} points each, or they get
            away with {ESCAPE_POINTS}.
          </li>
        </ol>
      </details>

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
