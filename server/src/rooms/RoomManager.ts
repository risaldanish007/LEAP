import { randomInt } from "node:crypto";
import {
  LOBBY_IDLE_MINUTES,
  GAME_COUNTDOWN_SECONDS,
  MIN_PLAYERS_TO_START,
  RECONNECT_GRACE_SECONDS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type DomainId,
  type RoomCreatePayload,
  type RoomPlayer,
  type RoomState,
  type SocketErrorCode,
  type GameEnd,
  type MatchEndReason,
} from "@leap/shared";
import type { Game, GameEvents, GameFactory } from "../games/Game.js";
import type { GameResult } from "../games/Game.js";
import {
  createMatchFinalizer,
  type MatchSaveInput,
  type MatchSaveOutcome,
} from "../games/saveMatch.js";

export interface RoomIdentity {
  userId: string;
  username: string;
  level: number;
  domain: DomainId;
}

interface RoomMember extends RoomPlayer {
  socketId: string;
  joinedAt: number;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

interface ManagedRoom {
  code: string;
  hostId: string;
  mode: RoomCreatePayload["mode"];
  size: RoomCreatePayload["size"];
  timerSeconds: RoomCreatePayload["timerSeconds"];
  status: RoomState["status"];
  players: RoomMember[];
  lastActivityAt: number;
  game?: Game;
  gameTimer?: ReturnType<typeof setInterval>;
}

interface RoomManagerOptions {
  generateCode?: () => string;
  now?: () => number;
  gameFactory?: GameFactory;
  saveMatch?: (input: MatchSaveInput) => Promise<MatchSaveOutcome>;
}

export type RoomGameEvent =
  | {
      type: "room";
      code: string;
      event: string;
      payload: unknown;
    }
  | {
      type: "player";
      code: string;
      userId: string;
      event: string;
      payload: unknown;
    };

export class RoomManagerError extends Error {
  constructor(
    public readonly code: SocketErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RoomManagerError";
  }
}

export class RoomManager {
  private readonly rooms = new Map<string, ManagedRoom>();
  private readonly userRooms = new Map<string, string>();
  private readonly listeners = new Set<(code: string) => void>();
  private readonly generateCode: () => string;
  private readonly now: () => number;
  private readonly gameFactory: GameFactory;
  private readonly saveMatch: (
    input: MatchSaveInput,
  ) => Promise<MatchSaveOutcome>;
  private readonly gameListeners = new Set<(event: RoomGameEvent) => void>();

  constructor(options: RoomManagerOptions = {}) {
    this.generateCode = options.generateCode ?? createRandomRoomCode;
    this.now = options.now ?? Date.now;
    this.gameFactory =
      options.gameFactory ??
      (() => {
        throw new Error("No game factory has been registered.");
      });
    this.saveMatch =
      options.saveMatch ?? (async () => ({ xpSaved: false, players: [] }));
  }

  subscribeGame(listener: (event: RoomGameEvent) => void): () => void {
    this.gameListeners.add(listener);
    return () => this.gameListeners.delete(listener);
  }

  subscribe(listener: (code: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  create(
    options: RoomCreatePayload,
    identity: RoomIdentity,
    socketId: string,
  ): RoomState {
    if (this.userRooms.has(identity.userId)) {
      throw new RoomManagerError(
        "ALREADY_IN_ROOM",
        "You are already in a room.",
      );
    }

    const code = this.createUniqueCode();
    const now = this.now();
    const room: ManagedRoom = {
      code,
      hostId: identity.userId,
      mode: options.mode,
      size: options.size,
      timerSeconds: options.timerSeconds,
      status: "lobby",
      players: [this.makeMember(identity, socketId, now, true)],
      lastActivityAt: now,
    };

    this.rooms.set(code, room);
    this.userRooms.set(identity.userId, code);
    this.notify(code);
    return this.toRoomState(room);
  }

  join(codeInput: string, identity: RoomIdentity, socketId: string): RoomState {
    const code = codeInput.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      throw new RoomManagerError(
        "ROOM_NOT_FOUND",
        "Room ended or was not found.",
      );
    }
    if (room.status !== "lobby") {
      throw new RoomManagerError(
        "MATCH_STARTED",
        "This room has already started.",
      );
    }
    if (this.userRooms.has(identity.userId)) {
      throw new RoomManagerError(
        "ALREADY_IN_ROOM",
        "You are already in a room.",
      );
    }
    if (room.players.length >= room.size) {
      throw new RoomManagerError("ROOM_FULL", "This room is full.");
    }

    room.players.push(this.makeMember(identity, socketId, this.now(), false));
    room.lastActivityAt = this.now();
    this.userRooms.set(identity.userId, code);
    this.notify(code);
    return this.toRoomState(room);
  }

  leave(userId: string, socketId?: string): RoomState | null {
    const room = this.getRoomForUserOrThrow(userId);
    const member = room.players.find((player) => player.userId === userId);
    if (!member || (socketId && member.socketId !== socketId)) {
      throw new RoomManagerError("NOT_IN_ROOM", "You are not in this room.");
    }

    if (room.status === "countdown" || room.status === "playing")
      room.game?.forfeit(userId);
    this.removeMember(room, member);
    if (room.players.length === 0) {
      this.closeRoom(room);
      this.notify(room.code);
      return null;
    }

    if (room.hostId === userId) {
      room.hostId = room.players[0].userId;
    }
    room.lastActivityAt = this.now();
    this.notify(room.code);
    return this.toRoomState(room);
  }

  start(userId: string): RoomState {
    const room = this.getRoomForUserOrThrow(userId);
    this.requireHost(room, userId);
    if (room.players.length < MIN_PLAYERS_TO_START) {
      throw new RoomManagerError(
        "NOT_ENOUGH_PLAYERS",
        `At least ${MIN_PLAYERS_TO_START} players are required to start.`,
      );
    }

    room.status = "countdown";
    this.notify(room.code);
    const playersAtStart = room.players.map(
      ({ userId, username, level, domain }) => ({
        userId,
        username,
        level,
        domain,
      }),
    );
    const finalizeOnce = createMatchFinalizer(this.saveMatch);
    let finalized = false;
    const gameReference: { current: Game | null } = { current: null };
    const events: GameEvents = {
      room: (event, payload) =>
        this.emitGame({ type: "room", code: room.code, event, payload }),
      player: (targetUserId, event, payload) =>
        this.emitGame({
          type: "player",
          code: room.code,
          userId: targetUserId,
          event,
          payload,
        }),
      status: (status) => {
        if (status === "results") return;
        room.status = status;
        this.notify(room.code);
      },
      end: (results, endReason) => {
        if (finalized) return;
        const currentGame = gameReference.current;
        if (!currentGame)
          throw new Error("Game ended before it was initialized.");
        const participantSnapshot = Object.freeze(
          results.map((result) => Object.freeze({ ...result })),
        );
        const matchSnapshot: MatchSaveInput = Object.freeze({
          matchId: currentGame.matchId,
          mode: room.mode,
          roomSize: room.size,
          durationSeconds: room.timerSeconds,
          endReason: endReason satisfies MatchEndReason,
          endedAt: new Date(this.now()).toISOString(),
          playerCountAtStart: playersAtStart.length,
          players: participantSnapshot,
        });
        finalized = true;
        void finalizeOnce(matchSnapshot)
          .then((outcome) =>
            this.publishGameEnd(room, participantSnapshot, outcome),
          )
          .catch((error: unknown) => {
            console.error("Could not finalize the match results.", error);
            this.publishGameEnd(room, participantSnapshot, {
              xpSaved: false,
              players: [],
            });
          });
      },
    };
    // TODO: Register future game modes through the same mode-agnostic Game port.
    const game = this.gameFactory(room.mode, events);
    gameReference.current = game;
    room.game = game;
    const startsAt = this.now() + GAME_COUNTDOWN_SECONDS * 1000;
    room.game.start(
      playersAtStart,
      { timerSeconds: room.timerSeconds },
      startsAt,
    );
    room.gameTimer = setInterval(() => {
      if (!room.game) return;
      room.game.tick(this.now());
      if (room.game.isFinished() && room.gameTimer) {
        clearInterval(room.gameTimer);
        room.gameTimer = undefined;
      }
    }, 100);
    room.gameTimer.unref?.();
    return this.toRoomState(room);
  }

  gameProgress(userId: string, payload: unknown): void {
    const room = this.getRoomForUserOrThrow(userId);
    if (room.status !== "playing" || !room.game) return;
    room.game.onPlayerEvent(userId, payload);
  }

  gameAnswer(userId: string, payload: unknown): void {
    const room = this.getRoomForUserOrThrow(userId);
    if (room.status !== "playing" || !room.game) return;
    room.game.onPlayerEvent(userId, payload);
  }

  rematch(userId: string): RoomState {
    const room = this.getRoomForUserOrThrow(userId);
    if (room.status !== "results") return this.toRoomState(room);
    room.status = "lobby";
    room.game = undefined;
    if (room.gameTimer) clearInterval(room.gameTimer);
    room.gameTimer = undefined;
    room.lastActivityAt = this.now();
    this.notify(room.code);
    return this.toRoomState(room);
  }

  disconnect(userId: string, socketId: string): RoomState | null {
    const room = this.getManagedRoomForUser(userId);
    const member = room?.players.find((player) => player.userId === userId);
    if (!room || !member || member.socketId !== socketId) return null;
    if (!member.connected) return this.toRoomState(room);

    member.connected = false;
    member.disconnectTimer = setTimeout(() => {
      const currentRoom = this.rooms.get(room.code);
      const currentMember = currentRoom?.players.find(
        (player) => player.userId === userId,
      );
      if (
        !currentRoom ||
        !currentMember ||
        currentMember.socketId !== socketId ||
        currentMember.connected
      ) {
        return;
      }

      this.removeMember(currentRoom, currentMember);
      currentRoom.game?.forfeit(userId);
      if (currentRoom.players.length === 0) {
        this.closeRoom(currentRoom);
      } else if (currentRoom.hostId === userId) {
        currentRoom.hostId = currentRoom.players[0].userId;
      }
      this.notify(currentRoom.code);
    }, RECONNECT_GRACE_SECONDS * 1000);

    this.notify(room.code);
    return this.toRoomState(room);
  }

  reconnect(
    identity: RoomIdentity,
    socketId: string,
    previousSocketId?: string,
  ): RoomState | null {
    const room = this.getManagedRoomForUser(identity.userId);
    const member = room?.players.find(
      (player) => player.userId === identity.userId,
    );
    if (!room || !member) return null;
    if (member.connected && member.socketId !== previousSocketId) {
      throw new RoomManagerError(
        "ALREADY_IN_ROOM",
        "You are already in a room.",
      );
    }

    if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
    member.socketId = socketId;
    member.username = identity.username;
    member.level = identity.level;
    member.domain = identity.domain;
    member.connected = true;
    member.disconnectTimer = null;
    room.lastActivityAt = this.now();
    this.notify(room.code);
    return this.toRoomState(room);
  }

  getGameView(userId: string): ReturnType<Game["getView"]> | null {
    const room = this.getManagedRoomForUser(userId);
    return room?.game?.getView(userId) ?? null;
  }

  getRoom(codeInput: string): RoomState | null {
    const room = this.rooms.get(codeInput.trim().toUpperCase());
    return room ? this.toRoomState(room) : null;
  }

  getRoomForUser(userId: string): RoomState | null {
    const code = this.userRooms.get(userId);
    return code ? this.getRoom(code) : null;
  }

  hasConnectedPlayer(userId: string): boolean {
    const code = this.userRooms.get(userId);
    const room = code ? this.rooms.get(code) : undefined;
    return Boolean(
      room?.players.some(
        (player) => player.userId === userId && player.connected,
      ),
    );
  }

  canReplaceSocket(userId: string, previousSocketId: unknown): boolean {
    if (typeof previousSocketId !== "string") return false;
    const code = this.userRooms.get(userId);
    const room = code ? this.rooms.get(code) : undefined;
    const member = room?.players.find((player) => player.userId === userId);
    return Boolean(member?.connected && member.socketId === previousSocketId);
  }

  cleanupIdleRooms(now = this.now()): string[] {
    const idleLimitMs = LOBBY_IDLE_MINUTES * 60 * 1000;
    const expiredCodes: string[] = [];

    for (const room of this.rooms.values()) {
      if (room.status === "lobby" && now - room.lastActivityAt >= idleLimitMs) {
        expiredCodes.push(room.code);
        this.closeRoom(room);
        this.notify(room.code);
      }
    }

    return expiredCodes;
  }

  private createUniqueCode(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const code = this.generateCode();
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomManagerError(
      "INTERNAL_ERROR",
      "Could not create a unique room code. Try again.",
    );
  }

  private makeMember(
    identity: RoomIdentity,
    socketId: string,
    joinedAt: number,
    isHost: boolean,
  ): RoomMember {
    return {
      userId: identity.userId,
      username: identity.username,
      level: identity.level,
      domain: identity.domain,
      isHost,
      connected: true,
      socketId,
      joinedAt,
      disconnectTimer: null,
    };
  }

  private getRoomForUserOrThrow(userId: string): ManagedRoom {
    const code = this.userRooms.get(userId);
    const room = code ? this.rooms.get(code) : undefined;
    if (!room) {
      throw new RoomManagerError("NOT_IN_ROOM", "You are not in a room.");
    }
    return room;
  }

  private getManagedRoomForUser(userId: string): ManagedRoom | null {
    const code = this.userRooms.get(userId);
    return code ? (this.rooms.get(code) ?? null) : null;
  }

  private requireHost(room: ManagedRoom, userId: string): void {
    if (room.hostId !== userId) {
      throw new RoomManagerError(
        "NOT_HOST",
        "Only the host can start the match.",
      );
    }
  }

  private removeMember(room: ManagedRoom, member: RoomMember): void {
    if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
    room.players = room.players.filter(
      (player) => player.userId !== member.userId,
    );
    this.userRooms.delete(member.userId);
  }

  private closeRoom(room: ManagedRoom): void {
    if (room.gameTimer) clearInterval(room.gameTimer);
    for (const member of room.players) {
      if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
      this.userRooms.delete(member.userId);
    }
    this.rooms.delete(room.code);
  }

  private toRoomState(room: ManagedRoom): RoomState {
    return {
      code: room.code,
      hostId: room.hostId,
      mode: room.mode,
      size: room.size,
      timerSeconds: room.timerSeconds,
      status: room.status,
      players: room.players.map((player) => ({
        userId: player.userId,
        username: player.username,
        level: player.level,
        domain: player.domain,
        isHost: player.userId === room.hostId,
        connected: player.connected,
      })),
    };
  }

  private notify(code: string): void {
    for (const listener of this.listeners) listener(code);
  }

  private emitGame(event: RoomGameEvent): void {
    for (const listener of this.gameListeners) listener(event);
  }

  private publishGameEnd(
    room: ManagedRoom,
    results: readonly GameResult[],
    outcome: MatchSaveOutcome,
  ): void {
    const savedByPlayer = new Map(
      outcome.players.map((player) => [player.userId, player]),
    );
    const baseResults = results.map((result) => ({ ...result }));
    const payload: GameEnd = outcome.xpSaved
      ? {
          xpSaved: true,
          results: baseResults.map((result) => {
            const saved = savedByPlayer.get(result.userId);
            if (!saved) {
              throw new Error(`No saved XP result for ${result.userId}.`);
            }
            return {
              ...result,
              xpAwarded: saved.xpAwarded,
              totalXp: saved.totalXp,
              levelBefore: saved.levelBefore,
              levelAfter: saved.levelAfter,
            };
          }),
        }
      : { xpSaved: false, results: baseResults };
    room.status = "results";
    this.notify(room.code);
    this.emitGame({
      type: "room",
      code: room.code,
      event: "game:end",
      payload,
    });
  }
}

function createRandomRoomCode(): string {
  let code = "";
  for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}
