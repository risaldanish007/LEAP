import { randomInt } from "node:crypto";
import {
  LOBBY_IDLE_MINUTES,
  GAME_COUNTDOWN_SECONDS,
  MIN_PLAYERS_TO_START,
  RECONNECT_GRACE_SECONDS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_COOLDOWN_MINUTES,
  ROOM_CODE_LENGTH,
  ROOM_SIZES,
  type DomainId,
  type GameEnd,
  type MatchEndReason,
  type RoomCreatePayload,
  type RoomPlayer,
  type RoomState,
  type SocketErrorCode,
} from "@leap/shared";
import type {
  Game,
  GameEvents,
  GameFactory,
  GameResult,
} from "../games/Game.js";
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

interface RoomMember extends Omit<RoomPlayer, "isHost" | "connected"> {
  sockets: Set<string>;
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
  bannedUserIds: Set<string>;
  rematchUserIds: Set<string>;
  lastGameEnd: GameEnd | null;
  notice: string | null;
  lastActivityAt: number;
  game?: Game;
  gameTimer?: ReturnType<typeof setInterval>;
}

interface RoomManagerOptions {
  generateCode?: () => string;
  now?: () => number;
  gameFactory?: GameFactory;
  saveMatch?: (input: MatchSaveInput) => Promise<MatchSaveOutcome>;
  reconnectGraceSeconds?: number;
  codeCooldownMinutes?: number;
}

export type RoomCloseReason = "idle" | "empty";

export type RoomGameEvent =
  | { type: "room"; code: string; event: string; payload: unknown }
  | {
      type: "player";
      code: string;
      userId: string;
      event: string;
      payload: unknown;
    };

export interface RoomChange {
  code: string;
  state: RoomState | null;
  closed: boolean;
  removedSocketIds: string[];
  kickedUserId?: string;
  closeReason?: RoomCloseReason;
}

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
  private readonly roomByUser = new Map<string, string>();
  private readonly socketsByUser = new Map<string, Set<string>>();
  private readonly userBySocket = new Map<string, string>();
  private readonly closedCodes = new Map<string, number>();
  private readonly listeners = new Set<(code: string) => void>();
  private readonly changeListeners = new Set<(change: RoomChange) => void>();
  private readonly gameListeners = new Set<(event: RoomGameEvent) => void>();
  private readonly generateCode: () => string;
  private readonly now: () => number;
  private readonly reconnectGraceMs: number;
  private readonly codeCooldownMs: number;
  private readonly gameFactory: GameFactory;
  private readonly saveMatch: (
    input: MatchSaveInput,
  ) => Promise<MatchSaveOutcome>;

  constructor(options: RoomManagerOptions = {}) {
    this.generateCode = options.generateCode ?? createRandomRoomCode;
    this.now = options.now ?? Date.now;
    this.reconnectGraceMs =
      (options.reconnectGraceSeconds ?? RECONNECT_GRACE_SECONDS) * 1000;
    this.codeCooldownMs =
      (options.codeCooldownMinutes ?? ROOM_CODE_COOLDOWN_MINUTES) * 60_000;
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

  subscribeChanges(listener: (change: RoomChange) => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  /** Register a live authenticated socket and resume a held seat if present. */
  connect(identity: RoomIdentity, socketId: string): RoomState | null {
    const currentOwner = this.userBySocket.get(socketId);
    if (currentOwner && currentOwner !== identity.userId) {
      throw new RoomManagerError("INTERNAL_ERROR", "Socket identity changed.");
    }
    this.trackSocket(identity.userId, socketId);

    const room = this.getManagedRoomForUser(identity.userId);
    const member = room?.players.find(
      (player) => player.userId === identity.userId,
    );
    if (!room || !member) return null;

    const wasDisconnected = member.sockets.size === 0;
    member.sockets.add(socketId);
    if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
    member.disconnectTimer = null;
    member.username = identity.username;
    member.level = identity.level;
    member.domain = identity.domain;
    if (wasDisconnected) this.notify(room.code);
    return this.toRoomState(room);
  }

  /** Compatibility name for code paths that explicitly mean reconnect. */
  reconnect(identity: RoomIdentity, socketId: string): RoomState | null {
    return this.connect(identity, socketId);
  }

  create(
    options: RoomCreatePayload,
    identity: RoomIdentity,
    socketId: string,
  ): RoomState {
    this.assertValidCreateOptions(options);
    if (this.roomByUser.has(identity.userId)) this.throwAlreadyInRoom();
    this.trackSocket(identity.userId, socketId);

    const code = this.createUniqueCode();
    const now = this.now();
    const room: ManagedRoom = {
      code,
      hostId: identity.userId,
      mode: options.mode,
      size: options.size,
      timerSeconds: options.timerSeconds,
      status: "lobby",
      players: [this.makeMember(identity, socketId, now)],
      bannedUserIds: new Set(),
      rematchUserIds: new Set(),
      lastGameEnd: null,
      notice: null,
      lastActivityAt: now,
    };
    this.rooms.set(code, room);
    this.roomByUser.set(identity.userId, code);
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
    if (room.bannedUserIds.has(identity.userId)) {
      throw new RoomManagerError(
        "ROOM_BANNED",
        "You were removed from this room.",
      );
    }
    if (this.roomByUser.has(identity.userId)) this.throwAlreadyInRoom();
    if (room.status !== "lobby") {
      throw new RoomManagerError(
        "MATCH_STARTED",
        "This room has already started.",
      );
    }
    if (room.players.length >= room.size) {
      throw new RoomManagerError("ROOM_FULL", "This room is full.");
    }

    this.trackSocket(identity.userId, socketId);
    room.players.push(this.makeMember(identity, socketId, this.now()));
    room.lastActivityAt = this.now();
    room.notice = null;
    this.roomByUser.set(identity.userId, code);
    this.notify(code);
    return this.toRoomState(room);
  }

  /** Explicit leave is idempotent and removes the user's whole room seat. */
  leave(userId: string, socketId?: string): RoomState | null {
    const room = this.getManagedRoomForUser(userId);
    const member = room?.players.find((player) => player.userId === userId);
    if (!room || !member) return null;
    if (socketId && this.userBySocket.get(socketId) !== userId) {
      throw new RoomManagerError("NOT_IN_ROOM", "You are not in this room.");
    }
    return this.removeFromRoom(room, member);
  }

  kick(hostId: string, targetUserId: string): RoomState {
    const room = this.getRoomForUserOrThrow(hostId);
    this.requireHost(room, hostId);
    if (room.status !== "lobby") {
      throw new RoomManagerError(
        "MATCH_STARTED",
        "Players can only be removed from the lobby.",
      );
    }
    if (hostId === targetUserId) {
      throw new RoomManagerError("NOT_ALLOWED", "You cannot remove yourself.");
    }
    const member = room.players.find(
      (player) => player.userId === targetUserId,
    );
    if (!member) {
      throw new RoomManagerError(
        "NOT_IN_ROOM",
        "That player is not in this room.",
      );
    }
    room.bannedUserIds.add(targetUserId);
    const state = this.removeFromRoom(room, member, targetUserId);
    if (!state)
      throw new RoomManagerError(
        "INTERNAL_ERROR",
        "The room unexpectedly closed.",
      );
    return state;
  }

  start(userId: string): RoomState {
    const room = this.getRoomForUserOrThrow(userId);
    if (room.hostId !== userId) {
      throw new RoomManagerError(
        "NOT_HOST",
        "Only the host can start the match.",
      );
    }
    if (room.status !== "lobby") return this.toRoomState(room);
    if (room.players.length < MIN_PLAYERS_TO_START) {
      throw new RoomManagerError(
        "NOT_ENOUGH_PLAYERS",
        "At least 2 players are required to start.",
      );
    }
    if (room.players.some((player) => player.sockets.size === 0)) {
      throw new RoomManagerError(
        "PLAYERS_RECONNECTING",
        "Wait for reconnecting players before starting.",
      );
    }

    const playersAtStart = room.players.map(
      ({ userId: id, username, level, domain }) => ({
        userId: id,
        username,
        level,
        domain,
      }),
    );
    const finalizeOnce = createMatchFinalizer(this.saveMatch);
    let finalized = false;
    let game: Game | null = null;
    const events: GameEvents = {
      room: (event, payload) => {
        if (game && this.isCurrentGame(room, game)) {
          this.emitGame({ type: "room", code: room.code, event, payload });
        }
      },
      player: (targetUserId, event, payload) => {
        if (game && this.isCurrentGame(room, game)) {
          this.emitGame({
            type: "player",
            code: room.code,
            userId: targetUserId,
            event,
            payload,
          });
        }
      },
      status: (status) => {
        if (!game || !this.isCurrentGame(room, game) || status === "results")
          return;
        this.transitionStatus(room, status);
        this.notify(room.code);
      },
      end: (results, endReason) => {
        if (!game || finalized || !this.isCurrentGame(room, game)) return;
        const participantSnapshot = Object.freeze(
          results.map((result) => Object.freeze({ ...result })),
        );
        const matchSnapshot: MatchSaveInput = Object.freeze({
          matchId: game.matchId,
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
            this.publishGameEnd(room, game!, participantSnapshot, outcome),
          )
          .catch((error: unknown) => {
            console.error("Could not finalize the match results.", error);
            this.publishGameEnd(room, game!, participantSnapshot, {
              xpSaved: false,
              players: [],
            });
          });
      },
    };

    game = this.gameFactory(room.mode, events);
    room.game = game;
    room.lastGameEnd = null;
    room.rematchUserIds.clear();
    room.notice = null;
    room.lastActivityAt = this.now();
    this.transitionStatus(room, "countdown");
    this.notify(room.code);
    const startsAt = this.now() + GAME_COUNTDOWN_SECONDS * 1000;
    game.start(playersAtStart, { timerSeconds: room.timerSeconds }, startsAt);
    room.gameTimer = setInterval(() => {
      if (!this.isCurrentGame(room, game!)) return;
      game!.tick(this.now());
      if (game!.isFinished() && room.gameTimer) {
        clearInterval(room.gameTimer);
        room.gameTimer = undefined;
      }
    }, 100);
    room.gameTimer.unref?.();
    return this.toRoomState(room);
  }

  gameProgress(userId: string, payload: unknown): void {
    const room = this.getManagedRoomForUser(userId);
    if (room?.status === "playing" && room.game)
      room.game.onPlayerEvent(userId, payload);
  }

  gameAnswer(userId: string, payload: unknown): void {
    const room = this.getManagedRoomForUser(userId);
    if (room?.status === "playing" && room.game)
      room.game.onPlayerEvent(userId, payload);
  }

  /** First player's request opens the lobby; each player's request is idempotent. */
  rematch(userId: string): RoomState {
    const room = this.getRoomForUserOrThrow(userId);
    if (room.rematchUserIds.has(userId)) return this.toRoomState(room);
    if (room.status === "results") {
      this.transitionStatus(room, "lobby");
      this.clearGameTimer(room);
      room.game = undefined;
      room.notice = null;
    } else if (room.status !== "lobby") {
      return this.toRoomState(room);
    }
    room.rematchUserIds.add(userId);
    room.lastActivityAt = this.now();
    this.notify(room.code);
    return this.toRoomState(room);
  }

  /** Remove only this transport; a user's seat remains connected while any socket remains. */
  disconnect(userId: string, socketId: string): RoomState | null {
    if (this.userBySocket.get(socketId) !== userId) return null;
    this.userBySocket.delete(socketId);
    const userSockets = this.socketsByUser.get(userId);
    userSockets?.delete(socketId);
    if (userSockets?.size === 0) this.socketsByUser.delete(userId);

    const room = this.getManagedRoomForUser(userId);
    const member = room?.players.find((player) => player.userId === userId);
    if (!room || !member || !member.sockets.delete(socketId)) return null;
    if (member.sockets.size > 0) return this.toRoomState(room);

    member.disconnectTimer = setTimeout(() => {
      const currentRoom = this.rooms.get(room.code);
      const currentMember = currentRoom?.players.find(
        (player) => player.userId === userId,
      );
      if (!currentRoom || !currentMember || currentMember.sockets.size > 0)
        return;
      this.removeFromRoom(currentRoom, currentMember);
    }, this.reconnectGraceMs);
    member.disconnectTimer.unref?.();

    if (room.hostId === userId) this.passHost(room, userId);
    this.notify(room.code);
    return this.toRoomState(room);
  }

  getGameView(userId: string): ReturnType<Game["getView"]> | null {
    const room = this.getManagedRoomForUser(userId);
    return room?.game?.getView(userId) ?? null;
  }

  getGameEndForUser(userId: string): GameEnd | null {
    const room = this.getManagedRoomForUser(userId);
    if (!room || room.rematchUserIds.has(userId)) return null;
    return room.lastGameEnd;
  }

  getRoom(codeInput: string): RoomState | null {
    const room = this.rooms.get(codeInput.trim().toUpperCase());
    return room ? this.toRoomState(room) : null;
  }

  getRoomForUser(userId: string): RoomState | null {
    const code = this.roomByUser.get(userId);
    return code ? this.getRoom(code) : null;
  }

  getRoomCodes(): string[] {
    return [...this.rooms.keys()];
  }

  getSocketIdsForUser(userId: string): string[] {
    return [...(this.socketsByUser.get(userId) ?? [])];
  }

  hasConnectedPlayer(userId: string): boolean {
    return (this.socketsByUser.get(userId)?.size ?? 0) > 0;
  }

  cleanupIdleRooms(now = this.now()): string[] {
    const idleLimitMs = LOBBY_IDLE_MINUTES * 60_000;
    const closedCodes: string[] = [];
    for (const room of [...this.rooms.values()]) {
      if (room.status !== "lobby" || now - room.lastActivityAt < idleLimitMs)
        continue;
      closedCodes.push(room.code);
      while (room.players.length > 0) {
        const member = room.players[0];
        this.removeFromRoom(room, member, undefined, "idle");
      }
    }
    return closedCodes;
  }

  assertInvariants(): void {
    const seenUsers = new Set<string>();
    const seenSockets = new Set<string>();
    for (const [code, room] of this.rooms) {
      if (room.code !== code) throw new Error(`Room key mismatch for ${code}.`);
      if (room.players.length === 0)
        throw new Error(`Empty room ${code} is live.`);
      if (!(ROOM_SIZES as readonly number[]).includes(room.size))
        throw new Error(`Invalid capacity in ${code}.`);
      if (room.players.length > room.size)
        throw new Error(`Room ${code} exceeds capacity.`);
      const memberIds = new Set<string>();
      for (const member of room.players) {
        if (memberIds.has(member.userId) || seenUsers.has(member.userId)) {
          throw new Error(`Duplicate member ${member.userId}.`);
        }
        memberIds.add(member.userId);
        seenUsers.add(member.userId);
        if (this.roomByUser.get(member.userId) !== code) {
          throw new Error(`User lookup mismatch for ${member.userId}.`);
        }
        const sockets =
          this.socketsByUser.get(member.userId) ?? new Set<string>();
        if (member.sockets.size !== sockets.size)
          throw new Error(`Socket count mismatch for ${member.userId}.`);
        for (const socketId of member.sockets) {
          if (
            seenSockets.has(socketId) ||
            this.userBySocket.get(socketId) !== member.userId ||
            !sockets.has(socketId)
          ) {
            throw new Error(`Socket lookup mismatch for ${socketId}.`);
          }
          seenSockets.add(socketId);
        }
        if (member.sockets.size === 0 && !member.disconnectTimer) {
          throw new Error(
            `Disconnected member ${member.userId} has no grace timer.`,
          );
        }
        if (member.sockets.size > 0 && member.disconnectTimer) {
          throw new Error(
            `Connected member ${member.userId} still has a grace timer.`,
          );
        }
      }
      if (!memberIds.has(room.hostId))
        throw new Error(`Host is not a member of ${code}.`);
      if (room.bannedUserIds.size > 0 && !this.rooms.has(code))
        throw new Error(`Ban set outlived ${code}.`);
      if (
        (room.status === "countdown" || room.status === "playing") !==
        Boolean(room.game)
      ) {
        throw new Error(`Game/status mismatch in ${code}.`);
      }
      if (room.gameTimer && !room.game)
        throw new Error(`Orphan game timer in ${code}.`);
      if (room.status === "results" && !room.lastGameEnd)
        throw new Error(`Results missing in ${code}.`);
      if (
        room.players.some((player) => room.bannedUserIds.has(player.userId))
      ) {
        throw new Error(`Banned user remains in ${code}.`);
      }
    }
    if (seenUsers.size !== this.roomByUser.size)
      throw new Error("User lookup contains stale membership.");
    for (const [userId, code] of this.roomByUser) {
      if (
        !this.rooms
          .get(code)
          ?.players.some((member) => member.userId === userId)
      ) {
        throw new Error(`Stale room lookup for ${userId}.`);
      }
    }
    for (const [socketId, userId] of this.userBySocket) {
      if (!this.socketsByUser.get(userId)?.has(socketId))
        throw new Error(`Stale socket owner ${socketId}.`);
    }
    for (const [userId, socketIds] of this.socketsByUser) {
      for (const socketId of socketIds) {
        if (this.userBySocket.get(socketId) !== userId)
          throw new Error(`Stale user socket ${socketId}.`);
      }
    }
    for (const code of this.closedCodes.keys()) {
      if (this.rooms.has(code))
        throw new Error(`Live room ${code} is also in cooldown.`);
    }
  }

  hasConsistentMembership(): boolean {
    try {
      this.assertInvariants();
      return true;
    } catch {
      return false;
    }
  }

  private removeFromRoom(
    room: ManagedRoom,
    member: RoomMember,
    kickedUserId?: string,
    closeReason: RoomCloseReason = "empty",
  ): RoomState | null {
    const priorStatus = room.status;
    const removedSocketIds = [...member.sockets];
    if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
    member.disconnectTimer = null;
    member.sockets.clear();
    room.players = room.players.filter(
      (player) => player.userId !== member.userId,
    );
    if (this.roomByUser.get(member.userId) === room.code)
      this.roomByUser.delete(member.userId);
    if (room.hostId === member.userId && room.players.length > 0)
      this.passHost(room, member.userId);
    room.lastActivityAt = this.now();

    if (
      priorStatus === "countdown" &&
      room.players.length < MIN_PLAYERS_TO_START
    ) {
      this.clearGameTimer(room);
      room.game = undefined;
      room.notice = "Countdown cancelled because fewer than 2 players remain.";
      this.transitionStatus(room, "lobby");
    } else if (priorStatus === "countdown" || priorStatus === "playing") {
      room.game?.forfeit(member.userId);
    }

    const closed = room.players.length === 0;
    if (closed) this.closeRoom(room);
    this.notify(room.code, {
      closed,
      closeReason,
      kickedUserId,
      removedSocketIds,
    });
    return closed ? null : this.toRoomState(room);
  }

  private closeRoom(room: ManagedRoom): void {
    this.clearGameTimer(room);
    for (const member of room.players) {
      if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
      member.disconnectTimer = null;
    }
    room.game = undefined;
    this.rooms.delete(room.code);
    this.closedCodes.set(room.code, this.now());
  }

  private passHost(room: ManagedRoom, leavingUserId: string): void {
    const remaining = room.players.filter(
      (player) => player.userId !== leavingUserId,
    );
    const connected = remaining
      .filter((player) => player.sockets.size > 0)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    const next =
      connected[0] ?? [...remaining].sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (next) room.hostId = next.userId;
  }

  private transitionStatus(room: ManagedRoom, next: RoomState["status"]): void {
    const allowed: Record<RoomState["status"], readonly RoomState["status"][]> =
      {
        lobby: ["countdown"],
        countdown: ["playing", "lobby"],
        playing: ["results"],
        results: ["lobby"],
      };
    if (room.status === next) return;
    if (!allowed[room.status].includes(next)) {
      throw new Error(
        `Invalid room status transition ${room.status} -> ${next}.`,
      );
    }
    room.status = next;
  }

  private isCurrentGame(room: ManagedRoom, game: Game): boolean {
    return this.rooms.get(room.code) === room && room.game === game;
  }

  private clearGameTimer(room: ManagedRoom): void {
    if (room.gameTimer) clearInterval(room.gameTimer);
    room.gameTimer = undefined;
  }

  private publishGameEnd(
    room: ManagedRoom,
    game: Game,
    results: readonly GameResult[],
    outcome: MatchSaveOutcome,
  ): void {
    if (!this.isCurrentGame(room, game)) return;
    const savedByPlayer = new Map(
      outcome.players.map((player) => [player.userId, player]),
    );
    const baseResults = results.map((result) => ({ ...result }));
    const payload: GameEnd = outcome.xpSaved
      ? {
          xpSaved: true,
          results: baseResults.map((result) => {
            const saved = savedByPlayer.get(result.userId);
            if (!saved)
              throw new Error(`No saved XP result for ${result.userId}.`);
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
    this.clearGameTimer(room);
    room.game = undefined;
    room.lastGameEnd = payload;
    this.transitionStatus(room, "results");
    this.notify(room.code);
    this.emitGame({
      type: "room",
      code: room.code,
      event: "game:end",
      payload,
    });
  }

  private makeMember(
    identity: RoomIdentity,
    socketId: string,
    joinedAt: number,
  ): RoomMember {
    const sockets = new Set(this.socketsByUser.get(identity.userId) ?? []);
    sockets.add(socketId);
    return {
      userId: identity.userId,
      username: identity.username,
      level: identity.level,
      domain: identity.domain,
      sockets,
      joinedAt,
      disconnectTimer: null,
    };
  }

  private trackSocket(userId: string, socketId: string): void {
    const owner = this.userBySocket.get(socketId);
    if (owner && owner !== userId)
      throw new RoomManagerError(
        "INTERNAL_ERROR",
        "Socket is already assigned to another user.",
      );
    this.userBySocket.set(socketId, userId);
    const sockets = this.socketsByUser.get(userId) ?? new Set<string>();
    sockets.add(socketId);
    this.socketsByUser.set(userId, sockets);
  }

  private getRoomForUserOrThrow(userId: string): ManagedRoom {
    const room = this.getManagedRoomForUser(userId);
    if (!room)
      throw new RoomManagerError("NOT_IN_ROOM", "You are not in a room.");
    return room;
  }

  private getManagedRoomForUser(userId: string): ManagedRoom | null {
    const code = this.roomByUser.get(userId);
    return code ? (this.rooms.get(code) ?? null) : null;
  }

  private requireHost(room: ManagedRoom, userId: string): void {
    if (room.hostId !== userId) {
      throw new RoomManagerError(
        "NOT_HOST",
        "Only the host can perform this action.",
      );
    }
  }

  private throwAlreadyInRoom(): never {
    throw new RoomManagerError(
      "ALREADY_IN_ROOM",
      "You are already in a room. Leave it first.",
    );
  }

  private assertValidCreateOptions(options: RoomCreatePayload): void {
    const validSize = (ROOM_SIZES as readonly number[]).includes(options.size);
    const validTypeTimer =
      options.mode === "type-battle" &&
      [30, 60, 120].includes(options.timerSeconds ?? 0);
    const validQuizTimer =
      options.mode === "cs-quiz" && options.timerSeconds === null;
    if (!validSize || (!validTypeTimer && !validQuizTimer)) {
      throw new RoomManagerError(
        "VALIDATION_ERROR",
        "Room settings are invalid.",
      );
    }
  }

  private createUniqueCode(): string {
    const now = this.now();
    for (const [code, closedAt] of this.closedCodes) {
      if (now - closedAt >= this.codeCooldownMs) this.closedCodes.delete(code);
    }
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const code = this.generateCode().trim().toUpperCase();
      if (!isRoomCode(code)) continue;
      if (!this.rooms.has(code) && !this.closedCodes.has(code)) return code;
    }
    throw new RoomManagerError(
      "INTERNAL_ERROR",
      "Could not create a unique room code. Try again.",
    );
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
        connected: player.sockets.size > 0,
      })),
      notice: room.notice,
    };
  }

  private notify(
    code: string,
    options: {
      closed?: boolean;
      closeReason?: RoomCloseReason;
      kickedUserId?: string;
      removedSocketIds?: string[];
    } = {},
  ): void {
    for (const listener of this.listeners) listener(code);
    const room = this.rooms.get(code);
    const change: RoomChange = {
      code,
      state: room ? this.toRoomState(room) : null,
      closed: options.closed ?? false,
      removedSocketIds: options.removedSocketIds ?? [],
      ...(options.kickedUserId ? { kickedUserId: options.kickedUserId } : {}),
      ...(options.closeReason ? { closeReason: options.closeReason } : {}),
    };
    for (const listener of this.changeListeners) listener(change);
  }

  private emitGame(event: RoomGameEvent): void {
    for (const listener of this.gameListeners) listener(event);
  }
}

export function assertRoomInvariants(manager: RoomManager): void {
  manager.assertInvariants();
}

function isRoomCode(value: string): boolean {
  return (
    value.length === ROOM_CODE_LENGTH &&
    [...value].every((letter) => ROOM_CODE_ALPHABET.includes(letter))
  );
}

function createRandomRoomCode(): string {
  let code = "";
  for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}
