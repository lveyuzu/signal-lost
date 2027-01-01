import { useCallback, useEffect, useState } from "react";
import type { JoinResult, RoomView, Session } from "@signal-lost/shared";
import { loadSession, saveSession, socket } from "./socket";
import { Home } from "./screens/Home";
import { Lobby } from "./screens/Lobby";
import { Round } from "./screens/Round";
import { Results } from "./screens/Results";
import { Vote } from "./screens/Vote";
import { syncClock } from "./clock";
import { Backdrop } from "./components/Backdrop";
import { TitleArt } from "./components/TitleArt";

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
    syncClock(res.room.now);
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
    const onRoom = (next: RoomView) => {
      syncClock(next.now);
      setRoom(next);
    };
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("room", onRoom);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("room", onRoom);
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
  } else if (room.phase === "vote") {
    screen = <Vote room={room} me={session.playerId} onLeave={leave} />;
  } else if (room.phase === "results") {
    screen = <Results room={room} me={session.playerId} onLeave={leave} />;
  } else {
    screen = <Round room={room} me={session.playerId} onLeave={leave} />;
  }

  return (
    <>
      <Backdrop />
      <main className="app">
        <header className="brand">
          <TitleArt />
          <span className={`status ${connected ? "on" : "off"}`}>
            {connected ? "connected" : "reconnecting…"}
          </span>
        </header>
        {screen}
      </main>
    </>
  );
}
