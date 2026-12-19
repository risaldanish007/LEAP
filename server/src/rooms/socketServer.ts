import type { Server as NodeHttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import {
  SOCKET_EVENTS,
  type DomainId,
  roomCreateSchema,
  roomJoinSchema,
  roomLeaveSchema,
  roomKickSchema,
  roomRematchSchema,
  roomStartSchema,
  gameProgressRequestSchema,
  gameAnswerSchema,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SocketErrorCode,
  type RoomActionAck,
} from "@leap/shared";
import {
  RoomManager,
  RoomManagerError,
  type RoomIdentity,
  type RoomChange,
} from "./RoomManager.js";

interface InterServerEvents {
  "rooms:internal": () => void;
}

export interface SocketProfile {
  username: string;
  level: number;
  domain: DomainId;
}

interface SocketData {
  userId: string;
  profile: SocketProfile;
  roomCode?: string;
}

type LeapServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
type LeapSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

interface RateLimitState {
  windowStartedAt: number;
  eventCount: number;
}

type SafeSchema<T> = {
  safeParse: (
    value: unknown,
  ) =>
    | { success: true; data: T }
    | { success: false; error: { issues: Array<{ message: string }> } };
};

type AckFailure = { ok: false; code: SocketErrorCode; message: string };

export interface CreateSocketServerOptions {
  httpServer: NodeHttpServer;
  clientOrigin: string;
  roomManager: RoomManager;
  verifyToken: (token: string) => Promise<{ userId: string } | null>;
  loadProfile: (userId: string) => Promise<SocketProfile | null>;
  idleCleanupIntervalMs?: number | null;
  profileCheckIntervalMs?: number | null;
}

export interface SocketServerHandle {
  io: LeapServer;
  close(): Promise<void>;
}

/** Injectable entry point used by integration tests and production wiring. */
export function createSocketServer(
  options: CreateSocketServerOptions,
): SocketServerHandle {
  const { httpServer, clientOrigin, roomManager } = options;
  const io: LeapServer = new Server(httpServer, {
    cors: { origin: clientOrigin },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (typeof token !== "string" || token.length === 0) {
        next(new Error("A valid access token is required."));
        return;
      }
      const verified = await options.verifyToken(token);
      if (!verified) {
        next(new Error("Your session is invalid. Please sign in again."));
        return;
      }
      const profile = await options.loadProfile(verified.userId);
      if (!profile) {
        next(new Error("Create a profile before connecting to the lobby."));
        return;
      }
      socket.data.userId = verified.userId;
      socket.data.profile = profile;
      next();
    } catch {
      next(new Error("Could not verify your session right now."));
    }
  });

  const stopListening = roomManager.subscribeChanges((change) => {
    publishRoomChange(io, change);
  });
  const stopGameListening = roomManager.subscribeGame((event) => {
    if (event.type === "room") {
      (io.to(event.code).emit as (eventName: string, payload: unknown) => void)(
        event.event,
        event.payload,
      );
      return;
    }
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.userId === event.userId) {
        (socket.emit as (eventName: string, payload: unknown) => void)(
          event.event,
          event.payload,
        );
      }
    }
  });

  const profileCheckInterval =
    options.profileCheckIntervalMs === null
      ? null
      : setInterval(() => {
          void removeMissingProfiles(io, roomManager, options.loadProfile);
        }, options.profileCheckIntervalMs ?? 60_000);
  profileCheckInterval?.unref?.();

  io.on("connection", (socket) => {
    const identity = getIdentity(socket);
    const rateLimit: RateLimitState = {
      windowStartedAt: Date.now(),
      eventCount: 0,
    };
    try {
      const currentRoom = roomManager.connect(identity, socket.id);
      if (currentRoom) {
        socket.data.roomCode = currentRoom.code;
        void joinAndSendCurrentState(socket, roomManager, currentRoom.code);
      }
    } catch (error) {
      emitActionError(socket, error);
      socket.disconnect(true);
      return;
    }

    socket.on(SOCKET_EVENTS.roomCreate, (payload, acknowledge) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        roomCreateSchema,
        payload,
        20,
        acknowledge,
      );
      if (!parsed) return;
      if (!roomManager.takeUserAction(identity.userId, "create")) {
        acknowledge?.({
          ok: false,
          code: "RATE_LIMITED",
          message: "You can create up to 5 rooms per minute.",
        });
        return;
      }
      runAckAction(acknowledge, async () => {
        const state = roomManager.create(parsed, identity, socket.id);
        await joinAllUserSockets(io, roomManager, identity.userId, state.code);
        const currentState = roomManager.getRoomForUser(identity.userId);
        if (!currentState || currentState.code !== state.code) {
          throw new RoomManagerError("ROOM_NOT_FOUND", "Room ended.");
        }
        for (const userSocket of getSocketsForUser(
          io,
          roomManager,
          identity.userId,
        )) {
          userSocket.data.roomCode = state.code;
          userSocket.emit(SOCKET_EVENTS.roomState, currentState);
        }
        return { code: state.code, snapshot: currentState };
      });
    });

    socket.on(SOCKET_EVENTS.roomJoin, (payload, acknowledge) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        roomJoinSchema,
        payload,
        20,
        acknowledge,
      );
      if (!parsed) return;
      if (!roomManager.takeUserAction(identity.userId, "join")) {
        acknowledge?.({
          ok: false,
          code: "RATE_LIMITED",
          message: "You can try up to 10 room codes per minute.",
        });
        return;
      }
      runAckAction(acknowledge, async () => {
        const state = roomManager.join(parsed.code, identity, socket.id);
        await joinAllUserSockets(io, roomManager, identity.userId, state.code);
        const currentState = roomManager.getRoomForUser(identity.userId);
        if (!currentState || currentState.code !== state.code) {
          throw new RoomManagerError("ROOM_NOT_FOUND", "Room ended.");
        }
        for (const userSocket of getSocketsForUser(
          io,
          roomManager,
          identity.userId,
        )) {
          userSocket.data.roomCode = state.code;
          userSocket.emit(SOCKET_EVENTS.roomState, currentState);
        }
        return { snapshot: currentState };
      });
    });

    socket.on(SOCKET_EVENTS.roomLeave, (payload, acknowledge) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        roomLeaveSchema,
        payload,
        20,
        acknowledge,
      );
      if (!parsed) return;
      runAckAction(acknowledge, async () => {
        const code = socket.data.roomCode;
        const snapshot = roomManager.leave(identity.userId, socket.id);
        if (code)
          await leaveUserSockets(io, roomManager, identity.userId, code);
        return { snapshot };
      });
    });

    socket.on(SOCKET_EVENTS.roomKick, (payload, acknowledge) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        roomKickSchema,
        payload,
        20,
        acknowledge,
      );
      if (!parsed) return;
      runAckAction(acknowledge, async () => {
        const snapshot = roomManager.kick(identity.userId, parsed.userId);
        const targetCode = snapshot.code;
        await leaveUserSockets(io, roomManager, parsed.userId, targetCode);
        return { snapshot };
      });
    });

    socket.on(SOCKET_EVENTS.roomStart, (payload, acknowledge) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        roomStartSchema,
        payload,
        20,
        acknowledge,
      );
      if (!parsed) return;
      runAckAction(acknowledge, () => ({
        snapshot: roomManager.start(identity.userId),
      }));
    });

    socket.on(SOCKET_EVENTS.gameProgress, (payload) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        gameProgressRequestSchema,
        payload,
        10,
      );
      if (parsed)
        runRoomAction(socket, () =>
          roomManager.gameProgress(identity.userId, parsed),
        );
    });

    socket.on(SOCKET_EVENTS.gameAnswer, (payload) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        gameAnswerSchema,
        payload,
      );
      if (parsed)
        runRoomAction(socket, () =>
          roomManager.gameAnswer(identity.userId, parsed),
        );
    });

    socket.on(SOCKET_EVENTS.roomRematch, (payload, acknowledge) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        roomRematchSchema,
        payload,
        20,
        acknowledge,
      );
      if (parsed)
        runAckAction(acknowledge, () => ({
          snapshot: roomManager.rematch(identity.userId),
        }));
    });

    socket.on(SOCKET_EVENTS.roomSync, (acknowledge) => {
      try {
        acknowledge?.({
          ok: true,
          snapshot: roomManager.getRoomForUser(identity.userId),
        });
      } catch {
        acknowledge?.({
          ok: false,
          code: "SERVER_BUSY",
          message: "Could not sync room state.",
        });
      }
    });

    socket.on("disconnect", () => {
      roomManager.disconnect(identity.userId, socket.id);
      socket.data.roomCode = undefined;
    });
  });

  return {
    io,
    close: async () => {
      if (profileCheckInterval) clearInterval(profileCheckInterval);
      stopListening();
      stopGameListening();
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}

/** Production adapter retains Supabase auth/profile behavior. */
export async function createProductionRoomSocketServer(
  httpServer: NodeHttpServer,
  clientOrigin: string,
  roomManager: RoomManager,
): Promise<SocketServerHandle> {
  const { supabaseAdmin } = await import("../lib/supabaseAdmin.js");
  return createSocketServer({
    httpServer,
    clientOrigin,
    roomManager,
    verifyToken: async (token) => {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      return error || !data.user ? null : { userId: data.user.id };
    },
    loadProfile: async (userId) => {
      const { data, error } = await supabaseAdmin
        .from("profiles")
        .select("username, level, domain")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        username: data.username,
        level: data.level,
        domain: data.domain as DomainId,
      };
    },
  });
}

function publishRoomChange(io: LeapServer, change: RoomChange): void {
  const removedSockets = change.removedSocketIds
    .map((socketId) => io.sockets.sockets.get(socketId))
    .filter((socket): socket is LeapSocket => Boolean(socket));

  if (change.closed) {
    const closedPayload = {
      roomId: change.roomId,
      code: change.code,
      reason: change.closeReason ?? "empty",
    } as const;
    const broadcast =
      change.closeReason === "idle"
        ? io.to(change.code)
        : exceptSockets(io.to(change.code), change.removedSocketIds);
    broadcast.emit(SOCKET_EVENTS.roomClosed, closedPayload);
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.roomCode === change.code)
        socket.data.roomCode = undefined;
    }
    io.in(change.code).socketsLeave(change.code);
    for (const socket of removedSockets) {
      socket.data.roomCode = undefined;
      if (change.closeReason !== "idle") {
        socket.emit(SOCKET_EVENTS.roomLeft, {
          roomId: change.roomId,
          code: change.code,
        });
      }
      void socket.leave(change.code);
    }
    return;
  }

  for (const socket of removedSockets) {
    socket.data.roomCode = undefined;
    if (change.kickedUserId) {
      socket.emit(SOCKET_EVENTS.roomKicked, {
        roomId: change.roomId,
        code: change.code,
        message: "You were removed from the room by the host",
      });
    } else if (change.closeReason !== "idle") {
      socket.emit(SOCKET_EVENTS.roomLeft, {
        roomId: change.roomId,
        code: change.code,
      });
    }
    if (change.closeReason !== "idle") void socket.leave(change.code);
  }

  if (change.state) {
    const excluded =
      change.closeReason === "idle" ? [] : change.removedSocketIds;
    exceptSockets(io.to(change.code), excluded).emit(
      SOCKET_EVENTS.roomState,
      change.state,
    );
  }
}

function exceptSockets(
  operator: ReturnType<LeapServer["to"]>,
  socketIds: string[],
) {
  return socketIds.reduce(
    (current, socketId) => current.except(socketId),
    operator,
  );
}

function getSocketsForUser(
  io: LeapServer,
  roomManager: RoomManager,
  userId: string,
): LeapSocket[] {
  return roomManager
    .getSocketIdsForUser(userId)
    .map((socketId) => io.sockets.sockets.get(socketId))
    .filter((socket): socket is LeapSocket => Boolean(socket));
}

async function joinAllUserSockets(
  io: LeapServer,
  roomManager: RoomManager,
  userId: string,
  code: string,
): Promise<void> {
  await Promise.all(
    getSocketsForUser(io, roomManager, userId).map((socket) =>
      socket.join(code),
    ),
  );
}

async function leaveUserSockets(
  io: LeapServer,
  roomManager: RoomManager,
  userId: string,
  code: string,
): Promise<void> {
  const sockets = getSocketsForUser(io, roomManager, userId);
  for (const socket of sockets) {
    socket.data.roomCode = undefined;
    await socket.leave(code);
  }
}

async function joinAndSendCurrentState(
  socket: LeapSocket,
  roomManager: RoomManager,
  code: string,
): Promise<void> {
  await socket.join(code);
  if (!socket.connected) return;
  const state = roomManager.getRoom(code);
  if (state) socket.emit(SOCKET_EVENTS.roomState, state);
  const identity = getIdentity(socket);
  const view = roomManager.getGameView(identity.userId);
  if (view?.countdown)
    socket.emit(SOCKET_EVENTS.gameCountdown, view.countdown as never);
  if (view?.text) socket.emit(SOCKET_EVENTS.gameText, view.text as never);
  if (view?.progress)
    socket.emit(SOCKET_EVENTS.gameProgress, view.progress as never);
  if (view?.question)
    socket.emit(SOCKET_EVENTS.gameQuestion, view.question as never);
  if (view?.scores) socket.emit(SOCKET_EVENTS.gameScores, view.scores as never);
  if (view?.round) socket.emit(SOCKET_EVENTS.gameRound, view.round as never);
  if (view?.answerResult)
    socket.emit(SOCKET_EVENTS.gameAnswerResult, view.answerResult as never);
  const gameEnd = roomManager.getGameEndForUser(identity.userId);
  if (gameEnd) socket.emit(SOCKET_EVENTS.gameEnd, gameEnd);
}

function getIdentity(socket: LeapSocket): RoomIdentity {
  return {
    userId: socket.data.userId,
    username: socket.data.profile.username,
    level: socket.data.profile.level,
    domain: socket.data.profile.domain,
  };
}

function parseIncoming<T>(
  socket: LeapSocket,
  state: RateLimitState,
  schema: SafeSchema<T>,
  payload: unknown,
  maxEvents = 20,
  acknowledge?: (result: AckFailure) => void,
): T | undefined {
  const now = Date.now();
  if (now - state.windowStartedAt >= 1000) {
    state.windowStartedAt = now;
    state.eventCount = 0;
  }
  if (state.eventCount >= maxEvents) {
    const failure = {
      ok: false as const,
      code: "RATE_LIMITED" as const,
      message: "Too many room actions. Please wait a moment.",
    };
    if (acknowledge) acknowledge(failure);
    else socket.emit(SOCKET_EVENTS.error, failure);
    return undefined;
  }
  state.eventCount += 1;
  const result = schema.safeParse(payload);
  if (!result.success) {
    const failure = {
      ok: false as const,
      code: "INVALID" as const,
      message: result.error?.issues[0]?.message ?? "Invalid room action.",
    };
    if (acknowledge) acknowledge(failure);
    else socket.emit(SOCKET_EVENTS.error, failure);
    return undefined;
  }
  return result.data;
}

function runAckAction<T extends Record<string, unknown>>(
  acknowledge: ((result: RoomActionAck<T>) => void) | undefined,
  action: () => T | Promise<T>,
): void {
  try {
    void Promise.resolve(action())
      .then((result) => acknowledge?.({ ok: true, ...result }))
      .catch((error: unknown) => acknowledge?.(toAckFailure(error)));
  } catch (error) {
    acknowledge?.(toAckFailure(error));
  }
}

function toAckFailure(error: unknown): AckFailure {
  if (error instanceof RoomManagerError) {
    return { ok: false, code: error.code, message: error.message };
  }
  return {
    ok: false,
    code: "SERVER_BUSY",
    message: "The room action could not be completed.",
  };
}

async function removeMissingProfiles(
  io: LeapServer,
  roomManager: RoomManager,
  loadProfile: (userId: string) => Promise<SocketProfile | null>,
): Promise<void> {
  const userIds = new Set(
    [...io.sockets.sockets.values()].map((socket) => socket.data.userId),
  );
  for (const userId of userIds) {
    let profile: SocketProfile | null;
    try {
      profile = await loadProfile(userId);
    } catch {
      continue;
    }
    if (profile) continue;
    roomManager.leave(userId);
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.userId === userId) socket.disconnect(true);
    }
  }
}

function runRoomAction(socket: LeapSocket, action: () => void): void {
  try {
    action();
  } catch (error) {
    if (error instanceof RoomManagerError && error.code === "NOT_IN_ROOM")
      return;
    emitActionError(socket, error);
  }
}

function emitActionError(socket: LeapSocket, error: unknown): void {
  if (error instanceof RoomManagerError) {
    socket.emit(SOCKET_EVENTS.error, {
      code: error.code,
      message: error.message,
    });
  } else {
    socket.emit(SOCKET_EVENTS.error, {
      code: "SERVER_BUSY" satisfies SocketErrorCode,
      message: "The room action could not be completed.",
    });
  }
}
