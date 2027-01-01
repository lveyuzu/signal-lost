import { useState } from "react";
import { COLOR_PALETTE, EMOJI_PALETTE, MAX_SIGNAL_NUMBER, type Signal } from "@signal-lost/shared";
import { socket } from "../socket";
import { DrawPad } from "./DrawPad";
import { SignalTile } from "./SignalTile";

type Tab = Signal["kind"];
const TABS: { id: Tab; label: string }[] = [
  { id: "emoji", label: "Emoji" },
  { id: "color", label: "Color" },
  { id: "number", label: "Number" },
  { id: "line", label: "Draw" },
];

interface Props {
  signalsLeft: number;
  /** "jam" sends the jammer's one fake signal instead of a real one. */
  mode?: "transmit" | "jam";
}

/** Controls for picking one signal and sending it, as the transmitter or the jammer. */
export function Composer({ signalsLeft, mode = "transmit" }: Props) {
  const [tab, setTab] = useState<Tab>("emoji");
  const [draft, setDraft] = useState<Signal | null>(null);
  const [numberText, setNumberText] = useState("");
  const [padKey, setPadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const switchTab = (next: Tab) => {
    setTab(next);
    setDraft(null);
    setError(null);
  };

  const send = () => {
    if (!draft) return;
    socket.emit(mode === "jam" ? "jam" : "sendSignal", draft, (res) => {
      if (!res.ok) return setError(res.error);
      setError(null);
      setDraft(null);
      setNumberText("");
      setPadKey((k) => k + 1);
    });
  };

  if (signalsLeft === 0) {
    return <p className="muted center">You're out of signals. Fingers crossed!</p>;
  }

  return (
    <div className={`composer ${mode}`}>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "active" : ""}
            onClick={() => switchTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "emoji" && (
        <div className="palette emoji-grid">
          {EMOJI_PALETTE.map((emoji) => (
            <button
              key={emoji}
              className={draft?.kind === "emoji" && draft.emoji === emoji ? "picked" : ""}
              onClick={() => setDraft({ kind: "emoji", emoji })}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {tab === "color" && (
        <div className="palette color-grid">
          {COLOR_PALETTE.map((color) => (
            <button
              key={color}
              aria-label={color}
              className={draft?.kind === "color" && draft.color === color ? "picked" : ""}
              style={{ background: color }}
              onClick={() => setDraft({ kind: "color", color })}
            />
          ))}
        </div>
      )}

      {tab === "number" && (
        <input
          className="number-input"
          inputMode="numeric"
          placeholder={`0–${MAX_SIGNAL_NUMBER}`}
          value={numberText}
          onChange={(e) => {
            const text = e.target.value.replace(/\D/g, "").slice(0, String(MAX_SIGNAL_NUMBER).length);
            setNumberText(text);
            const value = Number(text);
            setDraft(text && value <= MAX_SIGNAL_NUMBER ? { kind: "number", value } : null);
          }}
          onKeyDown={(e) => e.key === "Enter" && send()}
        />
      )}

      {tab === "line" && (
        <DrawPad key={padKey} onChange={(points) => setDraft(points.length ? { kind: "line", points } : null)} />
      )}

      <div className="send-row">
        <div className="preview">{draft ? <SignalTile signal={draft} /> : <div className="signal md empty" />}</div>
        <button className="primary grow" disabled={!draft} onClick={send}>
          {mode === "jam" ? "Send fake signal" : `Send signal (${signalsLeft} left)`}
        </button>
      </div>
      {error && <p className="notice">{error}</p>}
    </div>
  );
}
