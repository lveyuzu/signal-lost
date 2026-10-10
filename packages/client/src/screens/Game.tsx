import type { RoomView } from "@signal-lost/shared";

interface Props {
  room: RoomView;
  me: string;
  onLeave: () => void;
}

// Placeholder until the round logic lands (milestone 2).
export function Game({ room, onLeave }: Props) {
  return (
    <section className="card center">
      <h2>Transmission started</h2>
      <p className="muted">
        {room.players.length} players are on the line. Rounds are coming in the next milestone.
      </p>
      <button className="link" onClick={onLeave}>
        Leave room
      </button>
    </section>
  );
}
