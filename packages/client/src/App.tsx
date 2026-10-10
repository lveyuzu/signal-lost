import { useCallback, useEffect, useState } from "react";
import type { JoinResult, RoomView, Session } from "@signal-lost/shared";
import { loadSession, saveSession, socket } from "./socket";
import { Home } from "./screens/Home";
import { Lobby } from "./screens/Lobby";
import { Game } from "./screens/Game";

export function App() {
  const [connected, setConnected] = useState(socket.connected);
  const [session, setSession] = useState<Session | null>(loadSession);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const enter = useCallback((res: JoinResult) => {
    if (!res.ok) {
      setNotice(res.error);
      return false;
    }
    saveSession(res.session);
    setSession(res.session);
    setRoom(res.room);
    setNotice(null);
    history.replaceState(null, "", `?room=${res.session.code}`);
    return true;
  }, []);

  const exit = useCallback((message: string | null = null) => {
    saveSession(null);
    setSession(null);
    setRoom(null);
    setNotice(message);
  }, []);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      // Reclaim our seat after a refresh or a dropped connection.
      const saved = loadSession();
      if (saved) {
        socket.emit("rejoin", saved, (res) => {
          if (!enter(res)) exit(res.ok ? null : res.error);
        });
      }
    };
    const onDisconnect = () => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("room", setRoom);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("room", setRoom);
    };
  }, [enter, exit]);

  const leave = () => {
    socket.emit("leaveRoom");
    history.replaceState(null, "", location.pathname);
    exit();
  };

  let screen;
  if (!session || !room) {
    screen = <Home connected={connected} notice={notice} onResult={enter} />;
  } else if (room.phase === "lobby") {
    screen = <Lobby room={room} me={session.playerId} onLeave={leave} />;
  } else {
    screen = <Game room={room} me={session.playerId} onLeave={leave} />;
  }

  return (
    <main className="app">
      <header className="brand">
        <span className="brand-mark" aria-hidden>📡</span>
        <h1>Signal Lost</h1>
        <span className={`status ${connected ? "on" : "off"}`}>
          {connected ? "connected" : "reconnecting…"}
        </span>
      </header>
      {screen}
    </main>
  );
}
