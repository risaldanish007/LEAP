import { randomInt, randomUUID } from "node:crypto";
import {
  MAX_CONCURRENT_ROOMS,
  LOBBY_IDLE_MINUTES,
  GAME_COUNTDOWN_SECONDS,
  MIN_PLAYERS_TO_START,
  RECONNECT_GRACE_SECONDS,
  ROOM_ACTION_WINDOW_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_COOLDOWN_MINUTES,
  ROOM_CODE_LENGTH,
  ROOM_CREATE_LIMIT,
  ROOM_JOIN_LIMIT,
  ROOM_SIZES,
  roomCreateSchema,
  roomChangeGameSchema,
  type RoomChangeGamePayload,
  type DomainId,
  type GameEnd,
  type GameProgressRequest,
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
  joinedVersion: number;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

interface ManagedRoom {
  roomId: string;
  matchId?: string;
  version: number;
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
  resultByUser: Map<string, GameEnd>;
  leftUserIds: Set<string>;
  notice: string | null;
  lastActivityAt: number;
  game?: Game;
  gameTimer?: ReturnType<typeof setInterval>;
  idleTimer?: ReturnType<typeof setTimeout>;
}

interface RoomManagerOptions {
  generateCode?: () => string;
  now?: () => number;
  gameFactory?: GameFactory;
  saveMatch?: (input: MatchSaveInput) => Promise<MatchSaveOutcome>;
  reconnectGraceSeconds?: number;
  codeCooldownMinutes?: number;
  maxRooms?: number;
  generateRoomId?: () => string;
}

export type RoomCloseReason = "idle" | "empty" | "ended";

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
  roomId: string;
  version: number;
  event: string;
  userId: string | null;
  reason: string;
  code: string;
  state: RoomState | null;
  closed: boolean;
  removedSocketIds: string[];
  kickedUserId?: string;
  closeReason?: RoomCloseReason;
}

export interface PendingRoomMembership {
  code: string;
  commit(): RoomState;
  rollback(): boolean;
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
  private readonly pendingCreates = new Map<string, ManagedRoom>();
  private readonly roomByUser = new Map<string, string>();
  private readonly pendingRoomByUser = new Map<string, string>();
  private readonly pendingSeatsByRoom = new Map<
    string,
    Map<string, RoomMember>
  >();
  private readonly socketsByUser = new Map<string, Set<string>>();
  private readonly userBySocket = new Map<string, string>();
  private readonly closedCodes = new Map<string, number>();
  private readonly versionsByRoomId = new Map<string, number>();
  private readonly userActionHistory = new Map<string, Map<string, number[]>>();
  private readonly listeners = new Set<(code: string) => void>();
  private readonly changeListeners = new Set<(change: RoomChange) => void>();
  private readonly gameListeners = new Set<(event: RoomGameEvent) => void>();
  private readonly generateCode: () => string;
  private readonly now: () => number;
  private readonly reconnectGraceMs: number;
  private readonly codeCooldownMs: number;
  private readonly maxRooms: number;
  private readonly generateRoomId: () => string;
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
    this.maxRooms = options.maxRooms ?? MAX_CONCURRENT_ROOMS;
    this.generateRoomId = options.generateRoomId ?? randomUUID;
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
      throw new RoomManagerError("INVALID", "Socket identity changed.");
    }
    this.trackSocket(identity.userId, socketId);

    const room = this.getManagedRoomForUser(identity.userId);
    const member = room?.players.find(
      (player) => player.userId === identity.userId,
    );
    if (!room || !member) return null;

    const wasDisconnected = member.sockets.size === 0;
    this.addToRoom(room, identity, socketId, "reconnected");
    if (!wasDisconnected) return this.toRoomState(room);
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
    return this.prepareCreate(options, identity, socketId).commit();
  }

  /** Reserve a room without publishing it until its sockets join successfully. */
  prepareCreate(
    options: RoomCreatePayload,
    identity: RoomIdentity,
    socketId: string,
  ): PendingRoomMembership {
    this.assertValidCreateOptions(options);
    if (
      this.roomByUser.has(identity.userId) ||
      this.pendingRoomByUser.has(identity.userId)
    )
      this.throwAlreadyInRoom();
    if (this.rooms.size + this.pendingCreates.size >= this.maxRooms) {
      throw new RoomManagerError(
        "SERVER_BUSY",
        "The room server is full. Try again later.",
      );
    }

    const code = this.createUniqueCode();
    const now = this.now();
    const room: ManagedRoom = {
      roomId: this.generateRoomId(),
      version: 0,
      code,
      hostId: identity.userId,
      mode: options.mode,
      size: options.size,
      timerSeconds: options.timerSeconds,
      status: "lobby",
      players: [],
      bannedUserIds: new Set(),
      rematchUserIds: new Set(),
      lastGameEnd: null,
      resultByUser: new Map(),
      leftUserIds: new Set(),
      notice: null,
      lastActivityAt: now,
    };
    this.trackSocket(identity.userId, socketId);
    const member = this.makeMember(identity, socketId, now);
    this.pendingCreates.set(code, room);
    this.pendingRoomByUser.set(identity.userId, code);
    let settled = false;
    return {
      code,
      commit: () => {
        if (
          settled ||
          this.pendingCreates.get(code) !== room ||
          this.pendingRoomByUser.get(identity.userId) !== code
        ) {
          throw new RoomManagerError(
            "SERVER_BUSY",
            "Room creation could not be committed. Please try again.",
          );
        }
        member.sockets.clear();
        for (const id of this.socketsByUser.get(identity.userId) ?? [])
          member.sockets.add(id);
        if (member.sockets.size === 0) {
          throw new RoomManagerError(
            "SERVER_BUSY",
            "Your connection closed before the room could be created. Try again.",
          );
        }
        settled = true;
        this.pendingCreates.delete(code);
        this.pendingRoomByUser.delete(identity.userId);
        room.players.push(member);
        this.rooms.set(code, room);
        this.roomByUser.set(identity.userId, code);
        this.refreshIdleTimer(room);
        this.notify(code, {
          event: "created",
          userId: identity.userId,
          reason: "created",
        });
        return this.toRoomState(room);
      },
      rollback: () => {
        if (settled) return false;
        settled = true;
        const wasReserved = this.pendingCreates.get(code) === room;
        if (wasReserved) this.pendingCreates.delete(code);
        if (this.pendingRoomByUser.get(identity.userId) === code)
          this.pendingRoomByUser.delete(identity.userId);
        return wasReserved;
      },
    };
  }

  join(codeInput: string, identity: RoomIdentity, socketId: string): RoomState {
    return this.prepareJoin(codeInput, identity, socketId).commit();
  }

  /** Reserve one seat without exposing it until its sockets join successfully. */
  prepareJoin(
    codeInput: string,
    identity: RoomIdentity,
    socketId: string,
  ): PendingRoomMembership {
    const code = codeInput.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      throw new RoomManagerError(
        "ROOM_NOT_FOUND",
        "Room ended or was not found.",
      );
    }
    if (room.bannedUserIds.has(identity.userId)) {
      throw new RoomManagerError("BANNED", "You were removed from this room.");
    }
    const currentCode = this.roomByUser.get(identity.userId);
    if (currentCode) {
      if (currentCode === code) {
        this.connect(identity, socketId);
        return {
          code,
          commit: () => this.toRoomState(room),
          rollback: () => true,
        };
      }
      this.throwAlreadyInRoom();
    }
    if (this.pendingRoomByUser.has(identity.userId)) this.throwAlreadyInRoom();
    if (room.status !== "lobby") {
      throw new RoomManagerError(
        "ROOM_STARTED",
        "This room has already started.",
      );
    }
    const pendingSeats = this.pendingSeatsByRoom.get(code) ?? new Map();
    if (room.players.length + pendingSeats.size >= room.size) {
      throw new RoomManagerError("ROOM_FULL", "This room is full.");
    }

    this.trackSocket(identity.userId, socketId);
    const member = this.makeMember(identity, socketId, this.now());
    const reservationId = randomUUID();
    pendingSeats.set(reservationId, member);
    this.pendingSeatsByRoom.set(code, pendingSeats);
    this.pendingRoomByUser.set(identity.userId, code);
    room.lastActivityAt = this.now();
    this.refreshIdleTimer(room);
    let settled = false;
    const releaseReservation = () => {
      const reservations = this.pendingSeatsByRoom.get(code);
      reservations?.delete(reservationId);
      if (reservations?.size === 0) this.pendingSeatsByRoom.delete(code);
      if (this.pendingRoomByUser.get(identity.userId) === code)
        this.pendingRoomByUser.delete(identity.userId);
    };
    return {
      code,
      commit: () => {
        if (
          settled ||
          this.rooms.get(code) !== room ||
          this.pendingSeatsByRoom.get(code)?.get(reservationId) !== member ||
          this.pendingRoomByUser.get(identity.userId) !== code ||
          room.status !== "lobby"
        ) {
          throw new RoomManagerError(
            "ROOM_NOT_FOUND",
            "The room changed before your seat could be confirmed. Try again.",
          );
        }
        member.sockets.clear();
        for (const id of this.socketsByUser.get(identity.userId) ?? [])
          member.sockets.add(id);
        if (member.sockets.size === 0) {
          throw new RoomManagerError(
            "SERVER_BUSY",
            "Your connection closed before your seat could be confirmed. Try again.",
          );
        }
        settled = true;
        releaseReservation();
        member.joinedVersion = room.version + 1;
        room.players.push(member);
        this.roomByUser.set(identity.userId, code);
        room.notice = null;
        this.notify(code, {
          event: "joined",
          userId: identity.userId,
          reason: "joined",
        });
        return this.toRoomState(room);
      },
      rollback: () => {
        if (settled) return false;
        settled = true;
        const wasReserved =
          this.pendingSeatsByRoom.get(code)?.get(reservationId) === member;
        releaseReservation();
        return wasReserved;
      },
    };
  }

  /** Explicit leave is idempotent and removes the user's whole room seat. */
  leave(
    userId: string,
    socketId?: string,
    membership?: Pick<RoomState, "roomId" | "version">,
  ): RoomState | null {
    const room = this.getManagedRoomForUser(userId);
    const member = room?.players.find((player) => player.userId === userId);
    if (!room || !member) return null;
    if (
      membership &&
      (membership.roomId !== room.roomId ||
        membership.version < member.joinedVersion)
    ) {
      throw new RoomManagerError(
        "NOT_IN_ROOM",
        "That room membership has ended.",
      );
    }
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
        "WRONG_STATE",
        "Players can only be removed from the lobby.",
      );
    }
    if (hostId === targetUserId) {
      throw new RoomManagerError("INVALID", "You cannot remove yourself.");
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
        "SERVER_BUSY",
        "The room unexpectedly closed.",
      );
    return state;
  }

  private checkRevision(
    room: ManagedRoom,
    expected: Pick<RoomState, "roomId" | "version">,
  ) {
    if (room.roomId !== expected.roomId || room.version !== expected.version)
      throw new RoomManagerError(
        "WRONG_STATE",
        "The room changed. Review the latest settings and try again.",
      );
  }

  changeGame(userId: string, payload: RoomChangeGamePayload): RoomState {
    const room = this.getRoomForUserOrThrow(userId);
    this.requireHost(room, userId);
    // The room remains in playing until the match finalizer publishes results.
    if (room.status !== "lobby" && room.status !== "results")
      throw new RoomManagerError(
        "WRONG_STATE",
        "Wait for the match to finish before changing games.",
      );
    const parsed = roomChangeGameSchema.safeParse(payload);
    if (!parsed.success)
      throw new RoomManagerError("INVALID", "Invalid game settings.");
    this.checkRevision(room, parsed.data);
    const { mode, timerSeconds } = parsed.data;
    const options = roomCreateSchema.safeParse({
      mode,
      timerSeconds,
      size: room.size,
    });
    if (!options.success)
      throw new RoomManagerError(
        "INVALID",
        "This game is unavailable for this room size.",
      );

    this.transitionStatus(room, "lobby");
    this.clearGameTimer(room);
    room.matchId = undefined;
    room.lastGameEnd = null;
    room.resultByUser.clear();
    room.rematchUserIds.clear();
    room.leftUserIds.clear();
    for (const player of room.players) player.forfeited = false;
    room.mode = mode;
    room.timerSeconds = timerSeconds;
    room.notice = null;
    room.lastActivityAt = this.now();
    this.refreshIdleTimer(room);
    this.notify(room.code, {
      event: "game_changed",
      userId,
      reason: "host_change_game",
    });
    return this.toRoomState(room);
  }

  start(
    userId: string,
    expected?: Pick<RoomState, "roomId" | "version">,
  ): RoomState {
    const room = this.getRoomForUserOrThrow(userId);
    if (expected) this.checkRevision(room, expected);
    if (room.hostId !== userId) {
      throw new RoomManagerError(
        "NOT_HOST",
        "Only the host can start the match.",
      );
    }
    if (room.status !== "lobby") {
      throw new RoomManagerError(
        "WRONG_STATE",
        "The room is not in the lobby.",
      );
    }
    if ((this.pendingSeatsByRoom.get(room.code)?.size ?? 0) > 0) {
      throw new RoomManagerError(
        "SERVER_BUSY",
        "A room update is still being applied. Try again in a moment.",
      );
    }
    if (room.players.length < MIN_PLAYERS_TO_START) {
      throw new RoomManagerError(
        "NEED_PLAYERS",
        "Need at least 2 players to start.",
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
    const roomId = room.roomId;
    let finalized = false;
    let game: Game | null = null;
    let matchStartedAt = this.now() + GAME_COUNTDOWN_SECONDS * 1000;
    let initializing = true;
    const pendingInitializationEvents: Array<() => void> = [];
    const runAfterInitialization = (callback: () => void) => {
      if (initializing) pendingInitializationEvents.push(callback);
      else callback();
    };
    const events: GameEvents = {
      room: (event, payload) => {
        runAfterInitialization(() => {
          if (game && this.isCurrentGame(room, game, roomId)) {
            if (this.syncForfeitedMembers(room, game)) {
              this.notify(room.code, {
                event: "forfeit_status",
                userId: null,
                reason: "game_forfeit",
              });
            }
            this.emitGame({ type: "room", code: room.code, event, payload });
          }
        });
      },
      player: (targetUserId, event, payload) => {
        runAfterInitialization(() => {
          const target = room.players.find(
            (player) => player.userId === targetUserId,
          );
          if (
            game &&
            this.isCurrentGame(room, game, roomId) &&
            target &&
            !target.forfeited
          ) {
            this.emitGame({
              type: "player",
              code: room.code,
              userId: targetUserId,
              event,
              payload,
            });
          }
        });
      },
      status: (status) => {
        runAfterInitialization(() => {
          if (
            !game ||
            !this.isCurrentGame(room, game, roomId) ||
            status === "results"
          )
            return;
          this.transitionStatus(room, status);
          this.notify(room.code, {
            event: status,
            userId: null,
            reason: `game_${status}`,
          });
        });
      },
      end: (results, endReason) => {
        runAfterInitialization(() => {
          if (!game || finalized || !this.isCurrentGame(room, game, roomId))
            return;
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
            startedAt: new Date(matchStartedAt).toISOString(),
            playerCountAtStart: playersAtStart.length,
            players: participantSnapshot,
          });
          finalized = true;
          void finalizeOnce(matchSnapshot)
            .then((outcome) =>
              this.publishGameEnd(
                room,
                game!,
                roomId,
                participantSnapshot,
                outcome,
              ),
            )
            .catch((error: unknown) => {
              console.error("Could not finalize the match results.", error);
              this.publishGameEnd(room, game!, roomId, participantSnapshot, {
                xpSaved: false,
                players: [],
              });
            });
        });
      },
    };

    let gameTimer: ReturnType<typeof setInterval> | undefined;
    try {
      game = this.gameFactory(room.mode, events);
      const startsAt = this.now() + GAME_COUNTDOWN_SECONDS * 1000;
      matchStartedAt = startsAt;
      game.start(playersAtStart, { timerSeconds: room.timerSeconds }, startsAt);
      gameTimer = setInterval(() => {
        if (!game || !this.isCurrentGame(room, game, roomId)) return;
        game.tick(this.now());
        if (game.isFinished() && room.gameTimer) {
          clearInterval(room.gameTimer);
          room.gameTimer = undefined;
        }
      }, 100);
      gameTimer.unref?.();
    } catch {
      initializing = false;
      if (gameTimer) clearInterval(gameTimer);
      if (game) {
        try {
          game.dispose();
        } catch (disposeError) {
          console.error(
            "Could not dispose a failed game initialization.",
            disposeError,
          );
        }
      }
      throw new RoomManagerError(
        "SERVER_BUSY",
        "Could not initialize the match. Please try again.",
      );
    }

    room.game = game;
    room.matchId = game.matchId;
    room.lastGameEnd = null;
    room.resultByUser.clear();
    room.leftUserIds.clear();
    room.rematchUserIds.clear();
    room.notice = null;
    room.lastActivityAt = this.now();
    this.clearIdleTimer(room);
    this.transitionStatus(room, "countdown");
    room.gameTimer = gameTimer;
    initializing = false;
    this.notify(room.code, { event: "started", userId, reason: "host_start" });
    for (const publish of pendingInitializationEvents) publish();
    return this.toRoomState(room);
  }

  gameProgress(userId: string, payload: GameProgressRequest): void {
    const room = this.getManagedRoomForUser(userId);
    if (!room || payload.matchId !== room.matchId) return;
    const member = room.players.find((player) => player.userId === userId);
    if (!member || member.forfeited)
      throw new RoomManagerError(
        "NOT_IN_ROOM",
        "You are not an active player.",
      );
    if (room.status === "playing" && room.game)
      room.game.onPlayerEvent(userId, payload);
  }

  gameAnswer(userId: string, payload: unknown): void {
    const room = this.getManagedRoomForUser(userId);
    if (!room) return;
    const member = room.players.find((player) => player.userId === userId);
    if (!member || member.forfeited)
      throw new RoomManagerError(
        "NOT_IN_ROOM",
        "You are not an active player.",
      );
    if (room.status === "playing" && room.game)
      room.game.onPlayerEvent(userId, payload);
  }

  /** First player's request opens the lobby; each player's request is idempotent. */
  rematch(userId: string, matchId?: string): RoomState {
    const room = this.getRoomForUserOrThrow(userId);
    if (matchId && matchId !== room.matchId)
      throw new RoomManagerError("WRONG_STATE", "That match has ended.");
    if (room.rematchUserIds.has(userId)) return this.toRoomState(room);
    if (room.status === "lobby" && !room.resultByUser.has(userId))
      return this.toRoomState(room);
    if (room.status === "results") {
      this.transitionStatus(room, "lobby");
      this.clearGameTimer(room);
      room.game = undefined;
      room.notice = null;
    } else if (room.status !== "lobby") {
      throw new RoomManagerError("WRONG_STATE", "The match has not ended yet.");
    }
    room.rematchUserIds.add(userId);
    room.lastActivityAt = this.now();
    this.refreshIdleTimer(room);
    this.notify(room.code, {
      event: "rematch",
      userId,
      reason: "player_rematch",
    });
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
      if (
        !currentRoom ||
        currentRoom.roomId !== room.roomId ||
        !currentMember ||
        currentMember.sockets.size > 0
      )
        return;
      this.removeFromRoom(currentRoom, currentMember);
    }, this.reconnectGraceMs);
    member.disconnectTimer.unref?.();

    if (
      room.hostId === userId &&
      room.players.some((player) => player.sockets.size > 0)
    ) {
      this.passHost(room, userId, true);
    }
    this.notify(room.code, {
      event: "disconnected",
      userId,
      reason: "last_socket_disconnected",
    });
    return this.toRoomState(room);
  }

  getGameView(userId: string): ReturnType<Game["getView"]> | null {
    const room = this.getManagedRoomForUser(userId);
    return room?.game?.getView(userId) ?? null;
  }

  getGameEndForUser(userId: string): GameEnd | null {
    const room = this.getManagedRoomForUser(userId);
    if (!room || room.rematchUserIds.has(userId)) return null;
    return room.resultByUser.get(userId) ?? null;
  }

  getMatchId(code: string) {
    return this.rooms.get(code)?.matchId;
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

  takeUserAction(userId: string, action: "create" | "join"): boolean {
    const limits = action === "create" ? ROOM_CREATE_LIMIT : ROOM_JOIN_LIMIT;
    const now = this.now();
    for (const [trackedUserId, trackedActions] of this.userActionHistory) {
      for (const [trackedAction, timestamps] of trackedActions) {
        const fresh = timestamps.filter(
          (time) => now - time < ROOM_ACTION_WINDOW_MS,
        );
        if (fresh.length > 0) trackedActions.set(trackedAction, fresh);
        else trackedActions.delete(trackedAction);
      }
      if (trackedActions.size === 0)
        this.userActionHistory.delete(trackedUserId);
    }
    const history =
      this.userActionHistory.get(userId) ?? new Map<string, number[]>();
    const recent = (history.get(action) ?? []).filter(
      (time) => now - time < ROOM_ACTION_WINDOW_MS,
    );
    if (recent.length >= limits) return false;
    recent.push(now);
    history.set(action, recent);
    this.userActionHistory.set(userId, history);
    return true;
  }

  getDebugSnapshot(): {
    roomCount: number;
    roomLookups: number;
    socketLookups: number;
    timers: number;
    banSets: number;
  } {
    let timers = 0;
    let banSets = 0;
    for (const room of this.rooms.values()) {
      if (room.idleTimer) timers += 1;
      if (room.gameTimer) timers += 1;
      for (const member of room.players) {
        if (member.disconnectTimer) timers += 1;
      }
      if (room.bannedUserIds.size > 0) banSets += 1;
    }
    return {
      roomCount: this.rooms.size,
      roomLookups: this.roomByUser.size,
      socketLookups: this.userBySocket.size,
      timers,
      banSets,
    };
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
      if (!room.roomId || room.version < 1)
        throw new Error(`Room identity/version invalid for ${code}.`);
      if (this.versionsByRoomId.get(room.roomId) !== room.version)
        throw new Error(`Room version history mismatch for ${code}.`);
      if (room.players.length === 0)
        throw new Error(`Empty room ${code} is live.`);
      if (!(ROOM_SIZES as readonly number[]).includes(room.size))
        throw new Error(`Invalid capacity in ${code}.`);
      if (room.players.length > room.size)
        throw new Error(`Room ${code} exceeds capacity.`);
      if (
        room.players.filter((player) => player.userId === room.hostId)
          .length !== 1
      )
        throw new Error(`Room ${code} does not have exactly one host member.`);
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
    const wasPlaying = priorStatus === "countdown" || priorStatus === "playing";
    if (wasPlaying) room.leftUserIds.add(member.userId);
    if (priorStatus === "results") {
      room.leftUserIds.add(member.userId);
      this.markPlayerLeftInResults(room, member.userId);
    }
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
      room.matchId = undefined;
      this.transitionStatus(room, "lobby");
    } else if (priorStatus === "countdown" || priorStatus === "playing") {
      room.game?.forfeit(member.userId);
    }

    const closed = room.players.length === 0;
    const event = kickedUserId ? "kicked" : closed ? "closed" : "left";
    let closedVersion: number | undefined;
    const reason =
      closeReason === "idle"
        ? "idle_timeout"
        : kickedUserId
          ? "host_kick"
          : "member_leave";
    if (closed) {
      room.version += 1;
      this.versionsByRoomId.set(room.roomId, room.version);
      closedVersion = room.version;
      this.closeRoom(room);
    } else this.refreshIdleTimer(room);
    this.notify(room.code, {
      closed,
      closeReason,
      kickedUserId,
      removedSocketIds,
      roomId: room.roomId,
      ...(closedVersion === undefined ? {} : { version: closedVersion }),
      event,
      userId: member.userId,
      reason,
    });
    return closed ? null : this.toRoomState(room);
  }

  private closeRoom(room: ManagedRoom): void {
    this.clearGameTimer(room);
    this.clearIdleTimer(room);
    for (const member of room.players) {
      if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
      member.disconnectTimer = null;
      if (this.roomByUser.get(member.userId) === room.code)
        this.roomByUser.delete(member.userId);
    }
    room.game = undefined;
    this.rooms.delete(room.code);
    this.closedCodes.set(room.code, this.now());
  }

  private passHost(
    room: ManagedRoom,
    leavingUserId: string,
    leaveDisconnectedHost = false,
  ): void {
    const remaining = room.players.filter(
      (player) => player.userId !== leavingUserId,
    );
    const connected = remaining
      .filter((player) => player.sockets.size > 0)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    const next = leaveDisconnectedHost
      ? connected[0]
      : (connected[0] ??
        [...remaining].sort((a, b) => a.joinedAt - b.joinedAt)[0]);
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

  private isCurrentGame(
    room: ManagedRoom,
    game: Game,
    roomId: string,
  ): boolean {
    return this.rooms.get(room.code)?.roomId === roomId && room.game === game;
  }

  private clearGameTimer(room: ManagedRoom): void {
    if (room.gameTimer) clearInterval(room.gameTimer);
    room.gameTimer = undefined;
  }

  private publishGameEnd(
    room: ManagedRoom,
    game: Game,
    roomId: string,
    results: readonly GameResult[],
    outcome: MatchSaveOutcome,
  ): void {
    if (!this.isCurrentGame(room, game, roomId)) return;
    const savedByPlayer = new Map(
      outcome.players.map((player) => [player.userId, player]),
    );
    const baseResults = results.map((result) => ({
      ...result,
      ...(room.leftUserIds.has(result.userId) ? { left: true } : {}),
    }));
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
              newBadges: saved.newBadges,
            };
          }),
        }
      : {
          xpSaved: false,
          results: baseResults.map((result) => ({ ...result, newBadges: [] })),
        };
    this.clearGameTimer(room);
    room.game = undefined;
    room.lastGameEnd = payload;
    room.resultByUser = new Map(
      results.map((result) => [result.userId, payload]),
    );
    this.transitionStatus(room, "results");
    this.notify(room.code, {
      event: "results",
      userId: null,
      reason: "match_finished",
    });
    this.emitGame({
      type: "room",
      code: room.code,
      event: "game:end",
      payload,
    });
  }

  private markPlayerLeftInResults(room: ManagedRoom, userId: string): void {
    for (const [resultOwnerId, result] of room.resultByUser) {
      const updated: GameEnd = result.xpSaved
        ? {
            ...result,
            results: result.results.map((playerResult) =>
              playerResult.userId === userId
                ? { ...playerResult, left: true }
                : playerResult,
            ),
          }
        : {
            ...result,
            results: result.results.map((playerResult) =>
              playerResult.userId === userId
                ? { ...playerResult, left: true }
                : playerResult,
            ),
          };
      room.resultByUser.set(resultOwnerId, updated);
      if (resultOwnerId !== userId) {
        this.emitGame({
          type: "player",
          code: room.code,
          userId: resultOwnerId,
          event: "game:end",
          payload: updated,
        });
      }
    }
  }

  private syncForfeitedMembers(room: ManagedRoom, game: Game): boolean {
    const resultByUser = new Map(
      game.getResults().map((result) => [result.userId, result]),
    );
    let changed = false;
    for (const member of room.players) {
      const forfeited = resultByUser.get(member.userId)?.forfeited ?? false;
      if (member.forfeited === forfeited) continue;
      member.forfeited = forfeited;
      changed = true;
    }
    return changed;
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
      forfeited: false,
      sockets,
      joinedAt,
      joinedVersion: 1,
      disconnectTimer: null,
    };
  }

  private trackSocket(userId: string, socketId: string): void {
    const owner = this.userBySocket.get(socketId);
    if (owner && owner !== userId)
      throw new RoomManagerError(
        "INVALID",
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
    if (!roomCreateSchema.safeParse(options).success) {
      throw new RoomManagerError("INVALID", "Room settings are invalid.");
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
      if (
        !this.rooms.has(code) &&
        !this.pendingCreates.has(code) &&
        !this.closedCodes.has(code)
      )
        return code;
    }
    throw new RoomManagerError(
      "SERVER_BUSY",
      "Could not create a unique room code. Try again.",
    );
  }

  private toRoomState(room: ManagedRoom): RoomState {
    return {
      roomId: room.roomId,
      ...(room.matchId ? { matchId: room.matchId } : {}),
      version: room.version,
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
        forfeited: player.forfeited,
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
      roomId?: string;
      version?: number;
      event?: string;
      userId?: string | null;
      reason?: string;
    } = {},
  ): void {
    const room = this.rooms.get(code);
    if (room) {
      room.version += 1;
      this.versionsByRoomId.set(room.roomId, room.version);
    }
    const version = options.version ?? room?.version ?? 0;
    const roomId = options.roomId ?? room?.roomId ?? "";
    const event = options.event ?? (options.closed ? "closed" : "updated");
    const userId = options.userId ?? null;
    const reason = options.reason ?? "room_state_changed";
    console.info(
      JSON.stringify({ event, roomId, code, userId, version, reason }),
    );
    for (const listener of this.listeners) listener(code);
    const change: RoomChange = {
      roomId,
      version,
      event,
      userId,
      reason,
      code,
      state: room ? this.toRoomState(room) : null,
      closed: options.closed ?? false,
      removedSocketIds: options.removedSocketIds ?? [],
      ...(options.kickedUserId ? { kickedUserId: options.kickedUserId } : {}),
      ...(options.closeReason ? { closeReason: options.closeReason } : {}),
    };
    for (const listener of this.changeListeners) listener(change);
  }

  private addToRoom(
    room: ManagedRoom,
    identity: RoomIdentity,
    socketId: string,
    event: "created" | "joined" | "reconnected",
  ): void {
    this.trackSocket(identity.userId, socketId);
    const member = room.players.find(
      (player) => player.userId === identity.userId,
    );
    if (member) {
      const wasDisconnected = member.sockets.size === 0;
      member.sockets.add(socketId);
      if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
      member.disconnectTimer = null;
      member.username = identity.username;
      member.level = identity.level;
      member.domain = identity.domain;
      if (wasDisconnected) {
        room.lastActivityAt = this.now();
        this.notify(room.code, {
          event: "reconnected",
          userId: identity.userId,
          reason: "seat_resumed",
        });
      }
      return;
    }
    room.players.push(this.makeMember(identity, socketId, this.now()));
    this.roomByUser.set(identity.userId, room.code);
    room.lastActivityAt = this.now();
    room.notice = null;
    this.refreshIdleTimer(room);
    this.notify(room.code, { event, userId: identity.userId, reason: event });
  }

  private refreshIdleTimer(room: ManagedRoom): void {
    this.clearIdleTimer(room);
    if (room.status !== "lobby") return;
    const roomId = room.roomId;
    const code = room.code;
    const delay = Math.max(
      1,
      LOBBY_IDLE_MINUTES * 60_000 - (this.now() - room.lastActivityAt),
    );
    room.idleTimer = setTimeout(() => {
      const current = this.rooms.get(code);
      if (!current || current.roomId !== roomId || current.status !== "lobby")
        return;
      const remaining =
        LOBBY_IDLE_MINUTES * 60_000 - (this.now() - current.lastActivityAt);
      if (remaining > 0) {
        this.refreshIdleTimer(current);
        return;
      }
      while (current.players.length > 0) {
        this.removeFromRoom(current, current.players[0], undefined, "idle");
      }
    }, delay);
    room.idleTimer.unref?.();
  }

  private clearIdleTimer(room: ManagedRoom): void {
    if (room.idleTimer) clearTimeout(room.idleTimer);
    room.idleTimer = undefined;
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
