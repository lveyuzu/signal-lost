import { useState, type FormEvent } from "react";
import { MAX_NAME_LENGTH, ROOM_CODE_LENGTH, type JoinResult } from "@signal-lost/shared";
import { socket } from "../socket";

interface Props {
  connected: boolean;
  notice: string | null;
  onResult: (res: JoinResult) => boolean;
}

export function Home({ connected, notice, onResult }: Props) {
  const invited = new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
  const [name, setName] = useState(() => localStorage.getItem("signal-lost:name") ?? "");
  const [code, setCode] = useState(invited);
  const [busy, setBusy] = useState(false);

  const submit = (kind: "create" | "join") => (e?: FormEvent) => {
    e?.preventDefault();
    localStorage.setItem("signal-lost:name", name.trim());
    setBusy(true);
    const done = (res: JoinResult) => {
      setBusy(false);
      onResult(res);
    };
    if (kind === "create") socket.emit("createRoom", { name }, done);
    else socket.emit("joinRoom", { code, name }, done);
  };

  const canJoin = connected && !busy && name.trim() !== "" && code.trim().length === ROOM_CODE_LENGTH;

  return (
    <section className="card">
      <p className="tagline">
        Get your team to guess the secret word using only signals.
        <br />
        One of you might be jamming the line.
      </p>

      <form onSubmit={submit("join")} className="stack">
        <label>
          Your name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_NAME_LENGTH}
            placeholder="e.g. Nova"
            autoFocus
          />
        </label>

        <div className="row">
          <label className="grow">
            Room code
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={ROOM_CODE_LENGTH}
              placeholder="ABCD"
            />
          </label>
          <button type="submit" disabled={!canJoin}>
            Join
          </button>
        </div>
      </form>

      <div className="divider">or</div>

      <button
        className="primary wide"
        onClick={() => submit("create")()}
        disabled={!connected || busy || name.trim() === ""}
      >
        Create a new room
      </button>

      {notice && <p className="notice">{notice}</p>}
    </section>
  );
}
