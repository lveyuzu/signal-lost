import { useState, type FormEvent } from "react";
import { MAX_GUESS_LENGTH, REVEAL_MS, ROUND_MS, type RoomView, type RoundView } from "@signal-lost/shared";
import { socket } from "../socket";
import { Composer } from "../components/Composer";
import { Scoreboard } from "../components/Scoreboard";
import { SignalTile } from "../components/SignalTile";
import { Timer } from "../components/Timer";

interface Props {
  room: RoomView;
  me: string;
  onLeave: () => void;
}

export function Round({ room, me, onLeave }: Props) {
  const round = room.round!;
  const names = new Map(room.players.map((p) => [p.id, p.name]));
  const nameOf = (id: string) => names.get(id) ?? "Someone";
  const isTransmitter = round.transmitterId === me;
  const isJammer = room.role === "jammer";
  const revealing = room.phase === "reveal";

  return (
    <section className="card round">
      <div className="round-head">
        <span className="muted">
          Round {round.number} of {round.total}
        </span>
        <span className="category">{round.category}</span>
      </div>
      <Timer endsAt={round.endsAt} totalMs={revealing ? REVEAL_MS : ROUND_MS} />
      {isJammer && <JammerBanner transmitting={isTransmitter} />}

      {revealing ? (
        <Reveal round={round} nameOf={nameOf} />
      ) : isTransmitter ? (
        <div className="secret">
          <span className="label">Your word</span>
          <span className="word">{round.word}</span>
          <span className="muted small">Send signals. No talking, no typing the word!</span>
        </div>
      ) : (
        <p className="who">
          <strong>{nameOf(round.transmitterId)}</strong> is transmitting…
        </p>
      )}

      <div
        className="signal-feed"
        aria-label="Signals"
        style={{ gridTemplateColumns: `repeat(${Math.max(5, round.signals.length + round.signalsLeft)}, 1fr)` }}
      >
        {round.signals.map((s, i) => (
          <SignalTile key={i} signal={s.signal} jammed={s.jammed} size="lg" />
        ))}
        {Array.from({ length: round.signalsLeft }, (_, i) => (
          <div key={`empty-${i}`} className="signal lg empty" />
        ))}
      </div>

      {!revealing && (isTransmitter ? <Composer signalsLeft={round.signalsLeft} /> : <GuessBox round={round} me={me} />)}
      {!revealing && isJammer && !isTransmitter && <JamPanel canJam={!!round.canJam} />}

      <GuessFeed round={round} nameOf={nameOf} me={me} />

      <h2>Scores</h2>
      <Scoreboard
        players={room.players}
        me={me}
        gains={revealing ? round.points : undefined}
        highlight={(p) =>
          p.id === round.transmitterId ? "📡" : round.solvedBy.includes(p.id) ? "✓ solved" : null
        }
      />

      <button className="link" onClick={onLeave}>
        Leave game
      </button>
    </section>
  );
}

function GuessBox({ round, me }: { round: RoundView; me: string }) {
  const [text, setText] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [shake, setShake] = useState(0);

  if (round.solvedBy.includes(me)) {
    return <p className="solved">✓ You got it! Waiting for the others…</p>;
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    socket.emit("guess", text, (res) => {
      if (!res.ok) return setFeedback(res.error);
      setFeedback(res.correct ? null : "Nope, try again.");
      if (!res.correct) setShake((n) => n + 1);
      setText("");
    });
  };

  return (
    <form className="guess-box" onSubmit={submit}>
      <input
        key={shake}
        className={shake ? "shake" : ""}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX_GUESS_LENGTH}
        placeholder="Your guess"
        autoFocus
        autoComplete="off"
      />
      <button className="primary" type="submit" disabled={!text.trim()}>
        Guess
      </button>
      {feedback && <p className="muted small full">{feedback}</p>}
    </form>
  );
}

function GuessFeed({ round, nameOf, me }: { round: RoundView; nameOf: (id: string) => string; me: string }) {
  if (round.guesses.length === 0) return null;
  return (
    <ul className="guess-feed">
      {[...round.guesses].reverse().map((g, i) => (
        <li key={round.guesses.length - i} className={g.correct ? "correct" : ""}>
          <span className="name">{g.playerId === me ? "You" : nameOf(g.playerId)}</span>
          {g.correct ? (
            <span>got it! {g.text && <span className="muted">({g.text})</span>}</span>
          ) : (
            <span className="wrong">{g.text}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Reveal({ round, nameOf }: { round: RoundView; nameOf: (id: string) => string }) {
  const solvers = round.solvedBy.map(nameOf);
  return (
    <div className="secret reveal">
      <span className="label">The word was</span>
      <span className="word">{round.word}</span>
      <span className="muted small">
        {solvers.length === 0
          ? "Nobody got it. The signal was lost…"
          : `Solved by ${solvers.join(", ")}`}
      </span>
    </div>
  );
}

function JammerBanner({ transmitting }: { transmitting: boolean }) {
  return (
    <div className="jammer-banner">
      <strong>🤫 You're the secret jammer.</strong>{" "}
      {transmitting
        ? "Transmit honestly this round: you still score for every solve."
        : "Slip one fake signal into this round. Don't get caught in the final vote."}
    </div>
  );
}

function JamPanel({ canJam }: { canJam: boolean }) {
  if (!canJam) return <p className="jammed-note">⚡ Jammed! Keep a straight face…</p>;
  return (
    <details className="jam-panel">
      <summary>⚡ Jam this round</summary>
      <Composer signalsLeft={1} mode="jam" />
    </details>
  );
}
