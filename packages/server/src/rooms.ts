import { randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  CATCH_POINTS,
  ESCAPE_POINTS,
  JAM_POINTS_PER_MISS,
  MAX_GUESS_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  REVEAL_MS,
  ROOM_CODE_LENGTH,
  ROUND_MS,
  SIGNALS_PER_ROUND,
  TRANSMITTER_POINTS_PER_SOLVE,
  VOTE_MS,
  normalizeRoomCode,
  type GuessEntry,
  type Outcome,
  type Phase,
  type RoomView,
  type Session,
  type Signal,
} from "@signal-lost/shared";
import { GameError } from "./errors.js";
import { guesserPoints, isCorrectGuess, parseSignal } from "./game.js";
import { WORDS, type WordCard } from "./words.js";

export { GameError };

/** Ignore guesses sent faster than this, per player. */
const GUESS_COOLDOWN_MS = 400;
/** Only the latest guesses are sent to clients. */
const GUESS_FEED_LIMIT = 50;

interface Player {
  id: string;
  token: string;
  name: string;
  connected: boolean;
}

interface Round {
  number: number;
  transmitterId: string;
  card: WordCard;
  signals: { signal: Signal; jammed: boolean }[];
  /** Whether the jammer has used their fake signal this round. */
  jammed: boolean;
  guesses: GuessEntry[];
  solvedBy: string[];
  points: Record<string, number>;
  endsAt: number;
  lastGuessAt: Map<string, number>;
}

interface Game {
  /** Transmitter order, fixed when the game starts. */
  order: string[];
  turn: number;
  scores: Map<string, number>;
  usedWords: Set<string>;
  round?: Round;
  /** The secret jammer, picked when the game starts. */
  jammerId: string;
  votes: Map<string, string>;
  voteEndsAt: number;
  outcome?: Outcome;
}

interface Room {
  code: string;
  phase: Phase;
  hostId: string;
  players: Player[];
  game?: Game;
  phaseTimer?: ReturnType<typeof setTimeout>;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

type Joined = { session: Session; room: RoomView };

// No I, O, 0 or 1, so codes are easy to read aloud.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export interface RoomManagerOptions {
  /** How long a room with nobody connected survives before it is deleted. */
  emptyRoomTtlMs?: number;
  roundMs?: number;
  revealMs?: number;
  voteMs?: number;
  words?: WordCard[];
  /** Picks the jammer from the players' ids; random by default. */
  pickJammer?: (ids: string[]) => string;
  /** Called after any change players should see, including timer-driven ones. */
  onRoomChanged?: (code: string) => void;
  onRoomDeleted?: (code: string) => void;
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private readonly emptyRoomTtlMs: number;
  private readonly roundMs: number;
  private readonly revealMs: number;
  private readonly voteMs: number;
  private readonly words: WordCard[];
  private readonly pickJammer: (ids: string[]) => string;
  private readonly onRoomChanged?: (code: string) => void;
  private readonly onRoomDeleted?: (code: string) => void;

  constructor(options: RoomManagerOptions = {}) {
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? 60_000;
    this.roundMs = options.roundMs ?? ROUND_MS;
    this.revealMs = options.revealMs ?? REVEAL_MS;
    this.voteMs = options.voteMs ?? VOTE_MS;
    this.words = options.words ?? WORDS;
    this.pickJammer = options.pickJammer ?? ((ids) => ids[randomInt(ids.length)]!);
    this.onRoomChanged = options.onRoomChanged;
    this.onRoomDeleted = options.onRoomDeleted;
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  /** The room as one player may see it. */
  view(rawCode: string, viewerId: string | null): RoomView {
    return this.toView(this.getRoom(rawCode), viewerId);
  }

  /** Ids of everyone seated in a room, for sending each their own view. */
  playerIds(code: string): string[] {
    return this.rooms.get(code)?.players.map((p) => p.id) ?? [];
  }

  // ---- Seats -------------------------------------------------------------

  create(rawName: string): Joined {
    const name = validateName(rawName);
    const code = this.newCode();
    const player = newPlayer(name);
    const room: Room = { code, phase: "lobby", hostId: player.id, players: [player] };
    this.rooms.set(code, room);
    return this.joined(room, player);
  }

  join(rawCode: string, rawName: string): Joined {
    const room = this.getRoom(rawCode);
    const name = validateName(rawName);
    if (room.phase !== "lobby") throw new GameError("That game has already started.");
    if (room.players.length >= MAX_PLAYERS) throw new GameError("That room is full.");
    if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      throw new GameError("Someone in that room already has that name.");
    }
    const player = newPlayer(name);
    room.players.push(player);
    this.cancelCleanup(room);
    this.changed(room);
    return this.joined(room, player);
  }

  rejoin(session: Session): Joined {
    const room = this.getRoom(session?.code ?? "");
    const player = room.players.find((p) => p.id === session.playerId);
    if (!player || player.token !== session.token) {
      throw new GameError("Your seat in that room is gone.");
    }
    player.connected = true;
    // If the host is still away, the first player back takes over.
    if (!room.players.find((p) => p.id === room.hostId)?.connected) room.hostId = player.id;
    this.cancelCleanup(room);
    this.changed(room);
    return this.joined(room, player);
  }

  /** The player's connection dropped; they keep their seat and can rejoin. */
  disconnect(code: string, playerId: string): void {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player) return;
    player.connected = false;
    if (room.hostId === playerId) this.passHost(room);
    if (room.players.every((p) => !p.connected)) this.scheduleCleanup(room);
    this.endRoundIfDone(room);
    this.endVoteIfDone(room);
    this.changed(room);
  }

  /** The player chose to leave; their seat is freed. */
  leave(code: string, playerId: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    room.players = room.players.filter((p) => p.id !== playerId);
    if (room.players.length === 0) {
      this.deleteRoom(room);
      return;
    }
    if (room.hostId === playerId) this.passHost(room);
    if (room.players.every((p) => !p.connected)) this.scheduleCleanup(room);

    if (room.game && room.phase !== "results" && room.players.length < 2) {
      this.finishGame(room); // Nobody left to play with.
    } else if (room.phase === "round" && room.game?.round?.transmitterId === playerId) {
      this.endRound(room); // The transmitter walked out.
    } else if (room.phase === "vote" && room.game?.jammerId === playerId) {
      this.finishGame(room, { caught: false, tally: {}, points: {} }); // The jammer fled.
    } else {
      this.endRoundIfDone(room);
      this.endVoteIfDone(room);
    }
    this.changed(room);
  }

  // ---- Game flow ---------------------------------------------------------

  start(code: string, playerId: string): void {
    const room = this.getRoom(code);
    if (room.hostId !== playerId) throw new GameError("Only the host can start the game.");
    if (room.phase !== "lobby") throw new GameError("The game has already started.");
    const connected = room.players.filter((p) => p.connected);
    if (connected.length < MIN_PLAYERS) {
      throw new GameError(`You need at least ${MIN_PLAYERS} players to start.`);
    }
    const order = connected.map((p) => p.id);
    room.game = {
      order,
      turn: 0,
      scores: new Map(room.players.map((p) => [p.id, 0])),
      usedWords: new Set(),
      jammerId: this.pickJammer(order),
      votes: new Map(),
      voteEndsAt: 0,
    };
    this.beginRound(room);
    this.changed(room);
  }

  sendSignal(code: string, playerId: string, raw: unknown): void {
    const room = this.getRoom(code);
    const round = this.activeRound(room);
    if (round.transmitterId !== playerId) throw new GameError("Only the transmitter sends signals.");
    if (realSignals(round) >= SIGNALS_PER_ROUND) throw new GameError("You're out of signals.");
    round.signals.push({ signal: parseSignal(raw), jammed: false });
    this.changed(room);
  }

  /** The jammer slips one fake signal into someone else's round. */
  jam(code: string, playerId: string, raw: unknown): void {
    const room = this.getRoom(code);
    const round = this.activeRound(room);
    if (room.game!.jammerId !== playerId) throw new GameError("Only the jammer can do that.");
    if (round.transmitterId === playerId) throw new GameError("You can't jam your own transmission.");
    if (round.jammed) throw new GameError("You've already jammed this round.");
    round.signals.push({ signal: parseSignal(raw), jammed: true });
    round.jammed = true;
    this.changed(room);
  }

  vote(code: string, playerId: string, targetId: unknown): void {
    const room = this.getRoom(code);
    const game = room.game;
    if (room.phase !== "vote" || !game) throw new GameError("There's no vote right now.");
    if (!room.players.some((p) => p.id === playerId)) throw new GameError("You're not in this room.");
    if (targetId === playerId) throw new GameError("You can't vote for yourself.");
    if (!room.players.some((p) => p.id === targetId)) throw new GameError("That player isn't here.");
    game.votes.set(playerId, targetId as string);
    this.endVoteIfDone(room);
    this.changed(room);
  }

  guess(code: string, playerId: string, rawText: unknown): { correct: boolean } {
    const room = this.getRoom(code);
    const round = this.activeRound(room);
    if (round.transmitterId === playerId) throw new GameError("You know the word already!");
    if (!room.players.some((p) => p.id === playerId)) throw new GameError("You're not in this room.");
    if (round.solvedBy.includes(playerId)) throw new GameError("You already got it.");

    const text = typeof rawText === "string" ? rawText.trim().slice(0, MAX_GUESS_LENGTH) : "";
    if (!text) throw new GameError("Type a guess first.");

    const now = Date.now();
    const last = round.lastGuessAt.get(playerId) ?? -Infinity;
    if (now - last < GUESS_COOLDOWN_MS) throw new GameError("Slow down a little.");
    round.lastGuessAt.set(playerId, now);

    const correct = isCorrectGuess(text, round.card.word);
    round.guesses.push({ playerId, correct, text });
    if (correct) {
      this.award(room, playerId, guesserPoints(round.solvedBy.length));
      this.award(room, round.transmitterId, TRANSMITTER_POINTS_PER_SOLVE);
      round.solvedBy.push(playerId);
      this.endRoundIfDone(room);
    }
    this.changed(room);
    return { correct };
  }

  backToLobby(code: string, playerId: string): void {
    const room = this.getRoom(code);
    if (room.hostId !== playerId) throw new GameError("Only the host can do that.");
    if (room.phase !== "results") throw new GameError("The game isn't over yet.");
    room.phase = "lobby";
    room.game = undefined; // Scores, roles and votes all reset.
    this.changed(room);
  }

  private beginRound(room: Room): void {
    const game = room.game!;
    // Skip anyone who left before their turn.
    while (game.turn < game.order.length && !room.players.some((p) => p.id === game.order[game.turn])) {
      game.turn++;
    }
    const transmitterId = game.order[game.turn];
    if (!transmitterId) {
      this.startVote(room);
      return;
    }
    const card = this.pickWord(game.usedWords);
    game.usedWords.add(card.word);
    game.round = {
      number: game.turn + 1,
      transmitterId,
      card,
      signals: [],
      jammed: false,
      guesses: [],
      solvedBy: [],
      points: {},
      endsAt: Date.now() + this.roundMs,
      lastGuessAt: new Map(),
    };
    room.phase = "round";
    this.setPhaseTimer(room, this.roundMs, () => this.endRound(room));
  }

  private endRound(room: Room): void {
    const round = room.game?.round;
    if (!round || room.phase !== "round") return;
    room.phase = "reveal";
    // The jammer scores for every guesser who missed a word they jammed.
    const game = room.game!;
    if (round.jammed && room.players.some((p) => p.id === game.jammerId)) {
      const misses = room.players.filter(
        (p) => p.id !== round.transmitterId && p.id !== game.jammerId && !round.solvedBy.includes(p.id),
      ).length;
      if (misses > 0) this.award(room, game.jammerId, misses * JAM_POINTS_PER_MISS);
    }
    round.endsAt = Date.now() + this.revealMs;
    this.setPhaseTimer(room, this.revealMs, () => {
      room.game!.turn++;
      this.beginRound(room);
    });
  }

  /** End the round early once every connected guesser has solved it. */
  private endRoundIfDone(room: Room): void {
    const round = room.game?.round;
    if (!round || room.phase !== "round") return;
    const waiting = room.players.filter(
      (p) => p.connected && p.id !== round.transmitterId && !round.solvedBy.includes(p.id),
    );
    if (waiting.length === 0 && round.solvedBy.length > 0) this.endRound(room);
  }

  private startVote(room: Room): void {
    const game = room.game!;
    game.round = undefined;
    if (!room.players.some((p) => p.id === game.jammerId)) {
      this.finishGame(room, { caught: false, tally: {}, points: {} }); // The jammer already left.
      return;
    }
    room.phase = "vote";
    game.votes = new Map();
    game.voteEndsAt = Date.now() + this.voteMs;
    this.setPhaseTimer(room, this.voteMs, () => this.tallyVotes(room));
  }

  /** Close the vote early once every connected player has voted. */
  private endVoteIfDone(room: Room): void {
    const game = room.game;
    if (room.phase !== "vote" || !game) return;
    const waiting = room.players.filter((p) => p.connected && !game.votes.has(p.id));
    if (waiting.length === 0 && game.votes.size > 0) this.tallyVotes(room);
  }

  private tallyVotes(room: Room): void {
    const game = room.game;
    if (room.phase !== "vote" || !game) return;
    const present = new Set(room.players.map((p) => p.id));
    const tally: Record<string, number> = {};
    for (const [voter, target] of game.votes) {
      if (present.has(voter) && present.has(target)) tally[target] = (tally[target] ?? 0) + 1;
    }
    const top = Math.max(0, ...Object.values(tally));
    const leaders = Object.keys(tally).filter((id) => tally[id] === top);
    // Caught only by a clear plurality: a tie lets the jammer slip away.
    const caught = top > 0 && leaders.length === 1 && leaders[0] === game.jammerId;

    const points: Record<string, number> = {};
    if (caught) {
      for (const [voter, target] of game.votes) {
        if (target === game.jammerId && present.has(voter)) points[voter] = CATCH_POINTS;
      }
    } else {
      points[game.jammerId] = ESCAPE_POINTS;
    }
    for (const [id, pts] of Object.entries(points)) game.scores.set(id, (game.scores.get(id) ?? 0) + pts);
    this.finishGame(room, { jammerId: game.jammerId, caught, tally, points });
  }

  private finishGame(room: Room, outcome?: Outcome): void {
    this.clearPhaseTimer(room);
    room.phase = "results";
    if (room.game) {
      room.game.round = undefined;
      room.game.outcome = outcome;
    }
  }

  private award(room: Room, playerId: string, points: number): void {
    const game = room.game!;
    const round = game.round!;
    game.scores.set(playerId, (game.scores.get(playerId) ?? 0) + points);
    round.points[playerId] = (round.points[playerId] ?? 0) + points;
  }

  private activeRound(room: Room): Round {
    if (room.phase !== "round" || !room.game?.round) throw new GameError("No round is running.");
    return room.game.round;
  }

  private pickWord(used: Set<string>): WordCard {
    const fresh = this.words.filter((w) => !used.has(w.word));
    const pool = fresh.length > 0 ? fresh : this.words;
    return pool[randomInt(pool.length)]!;
  }

  // ---- Views -------------------------------------------------------------

  private joined(room: Room, player: Player): Joined {
    return { session: sessionOf(room, player), room: this.toView(room, player.id) };
  }

  private toView(room: Room, viewerId: string | null): RoomView {
    const game = room.game;
    const round = game?.round;
    const revealed = room.phase === "reveal";
    const isJammer = !!game && room.phase !== "results" && viewerId === game.jammerId;
    const seesJams = revealed || (!!round && viewerId === round.transmitterId);

    return {
      code: room.code,
      phase: room.phase,
      hostId: room.hostId,
      now: Date.now(),
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        isHost: p.id === room.hostId,
        connected: p.connected,
        score: game?.scores.get(p.id) ?? 0,
      })),
      round: round && {
        number: round.number,
        total: game.order.length,
        transmitterId: round.transmitterId,
        category: round.card.category,
        word: revealed || viewerId === round.transmitterId ? round.card.word : undefined,
        signals: round.signals.map((s) => (seesJams ? { signal: s.signal, jammed: s.jammed } : { signal: s.signal })),
        // Others count fake signals as used too, so a jam can't be spotted by the counter.
        signalsLeft: Math.max(
          0,
          SIGNALS_PER_ROUND - (viewerId === round.transmitterId ? realSignals(round) : round.signals.length),
        ),
        canJam:
          isJammer && room.phase === "round" && viewerId !== round.transmitterId && !round.jammed ? true : undefined,
        guesses: round.guesses.slice(-GUESS_FEED_LIMIT).map((g) => ({
          playerId: g.playerId,
          correct: g.correct,
          text: g.correct && !revealed ? undefined : g.text,
        })),
        solvedBy: round.solvedBy,
        points: round.points,
        endsAt: round.endsAt,
      },
      role: isJammer ? "jammer" : undefined,
      vote:
        game && room.phase === "vote"
          ? {
              endsAt: game.voteEndsAt,
              voted: [...game.votes.keys()],
              mine: viewerId ? game.votes.get(viewerId) : undefined,
            }
          : undefined,
      outcome: room.phase === "results" ? game?.outcome : undefined,
    };
  }

  // ---- Housekeeping ------------------------------------------------------

  private changed(room: Room): void {
    if (this.rooms.get(room.code) === room) this.onRoomChanged?.(room.code);
  }

  private getRoom(rawCode: string): Room {
    const room = this.rooms.get(normalizeRoomCode(String(rawCode)));
    if (!room) throw new GameError("No room with that code.");
    return room;
  }

  /** Give host to the longest-seated connected player, if any. */
  private passHost(room: Room): void {
    const next = room.players.find((p) => p.connected && p.id !== room.hostId);
    if (next) room.hostId = next.id;
    else if (!room.players.some((p) => p.id === room.hostId) && room.players[0]) {
      room.hostId = room.players[0].id;
    }
  }

  private setPhaseTimer(room: Room, ms: number, fn: () => void): void {
    this.clearPhaseTimer(room);
    room.phaseTimer = setTimeout(() => {
      room.phaseTimer = undefined;
      fn();
      this.changed(room);
    }, ms);
  }

  private clearPhaseTimer(room: Room): void {
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    room.phaseTimer = undefined;
  }

  private scheduleCleanup(room: Room): void {
    this.cancelCleanup(room);
    room.cleanupTimer = setTimeout(() => this.deleteRoom(room), this.emptyRoomTtlMs);
    room.cleanupTimer.unref?.();
  }

  private cancelCleanup(room: Room): void {
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
    room.cleanupTimer = undefined;
  }

  private deleteRoom(room: Room): void {
    this.cancelCleanup(room);
    this.clearPhaseTimer(room);
    if (this.rooms.get(room.code) === room) {
      this.rooms.delete(room.code);
      this.onRoomDeleted?.(room.code);
    }
  }

  private newCode(): string {
    for (;;) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
  }
}

function realSignals(round: Round): number {
  return round.signals.filter((s) => !s.jammed).length;
}

function validateName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new GameError("Pick a name first.");
  if (name.length > MAX_NAME_LENGTH) {
    throw new GameError(`Names can be at most ${MAX_NAME_LENGTH} characters.`);
  }
  return name;
}

function newPlayer(name: string): Player {
  return { id: randomUUID(), token: randomBytes(24).toString("base64url"), name, connected: true };
}

function sessionOf(room: Room, player: Player): Session {
  return { code: room.code, playerId: player.id, token: player.token };
}
