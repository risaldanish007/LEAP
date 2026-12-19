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

export interface CreateSocketServerOptions {
  httpServer: NodeHttpServer;
  clientOrigin: string;
  roomManager: RoomManager;
  verifyToken: (token: string) => Promise<{ userId: string } | null>;
  loadProfile: (userId: string) => Promise<SocketProfile | null>;
  idleCleanupIntervalMs?: number | null;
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

  const cleanupInterval =
    options.idleCleanupIntervalMs === null
      ? null
      : setInterval(
          () => roomManager.cleanupIdleRooms(),
          options.idleCleanupIntervalMs ?? 60_000,
        );
  cleanupInterval?.unref?.();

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
      );
      if (!parsed) return;
      runRoomActionAsync(socket, async () => {
        const state = roomManager.create(parsed, identity, socket.id);
        await joinAllUserSockets(io, roomManager, identity.userId, state.code);
        const currentState = roomManager.getRoomForUser(identity.userId);
        if (!currentState || currentState.code !== state.code) return;
        for (const userSocket of getSocketsForUser(
          io,
          roomManager,
          identity.userId,
        )) {
          userSocket.data.roomCode = state.code;
          userSocket.emit(SOCKET_EVENTS.roomState, currentState);
        }
        acknowledge?.({ code: state.code });
      });
    });

    socket.on(SOCKET_EVENTS.roomJoin, (payload) => {
      const parsed = parseIncoming(socket, rateLimit, roomJoinSchema, payload);
      if (!parsed) return;
      runRoomActionAsync(socket, async () => {
        const state = roomManager.join(parsed.code, identity, socket.id);
        await joinAllUserSockets(io, roomManager, identity.userId, state.code);
        const currentState = roomManager.getRoomForUser(identity.userId);
        if (!currentState || currentState.code !== state.code) return;
        for (const userSocket of getSocketsForUser(
          io,
          roomManager,
          identity.userId,
        )) {
          userSocket.data.roomCode = state.code;
          userSocket.emit(SOCKET_EVENTS.roomState, currentState);
        }
      });
    });

    socket.on(SOCKET_EVENTS.roomLeave, (payload) => {
      const parsed = parseIncoming(socket, rateLimit, roomLeaveSchema, payload);
      if (!parsed) return;
      runRoomActionAsync(socket, async () => {
        const code = socket.data.roomCode;
        if (!code) {
          roomManager.leave(identity.userId, socket.id);
          return;
        }
        roomManager.leave(identity.userId, socket.id);
        await leaveUserSockets(io, roomManager, identity.userId, code);
      });
    });

    socket.on(SOCKET_EVENTS.roomKick, (payload) => {
      const parsed = parseIncoming(socket, rateLimit, roomKickSchema, payload);
      if (!parsed) return;
      runRoomAction(socket, () =>
        roomManager.kick(identity.userId, parsed.userId),
      );
    });

    socket.on(SOCKET_EVENTS.roomStart, (payload) => {
      const parsed = parseIncoming(socket, rateLimit, roomStartSchema, payload);
      if (!parsed) return;
      runRoomAction(socket, () => roomManager.start(identity.userId));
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

    socket.on(SOCKET_EVENTS.roomRematch, (payload) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        roomRematchSchema,
        payload,
      );
      if (parsed)
        runRoomAction(socket, () => roomManager.rematch(identity.userId));
    });

    socket.on("disconnect", () => {
      roomManager.disconnect(identity.userId, socket.id);
      socket.data.roomCode = undefined;
    });
  });

  return {
    io,
    close: async () => {
      if (cleanupInterval) clearInterval(cleanupInterval);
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
      if (error || !data) return null;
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
    const closedPayload = { reason: change.closeReason ?? "empty" } as const;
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
        socket.emit(SOCKET_EVENTS.roomLeft, { code: change.code });
      }
      void socket.leave(change.code);
    }
    return;
  }

  for (const socket of removedSockets) {
    socket.data.roomCode = undefined;
    if (change.kickedUserId) {
      socket.emit(SOCKET_EVENTS.roomKicked, {
        message: "You were removed from the room by the host",
      });
    } else if (change.closeReason !== "idle") {
      socket.emit(SOCKET_EVENTS.roomLeft, { code: change.code });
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
): T | undefined {
  const now = Date.now();
  if (now - state.windowStartedAt >= 1000) {
    state.windowStartedAt = now;
    state.eventCount = 0;
  }
  if (state.eventCount >= maxEvents) {
    socket.emit(SOCKET_EVENTS.error, {
      code: "RATE_LIMITED",
      message: "Too many room actions. Please wait a moment.",
    });
    return undefined;
  }
  state.eventCount += 1;
  const result = schema.safeParse(payload);
  if (!result.success) {
    socket.emit(SOCKET_EVENTS.error, {
      code: "VALIDATION_ERROR",
      message: result.error?.issues[0]?.message ?? "Invalid room action.",
    });
    return undefined;
  }
  return result.data;
}

function runRoomAction(socket: LeapSocket, action: () => void): void {
  try {
    action();
  } catch (error) {
    emitActionError(socket, error);
  }
}

function runRoomActionAsync(
  socket: LeapSocket,
  action: () => Promise<void>,
): void {
  void action().catch((error: unknown) => emitActionError(socket, error));
}

function emitActionError(socket: LeapSocket, error: unknown): void {
  if (error instanceof RoomManagerError) {
    socket.emit(SOCKET_EVENTS.error, {
      code: error.code,
      message: error.message,
    });
  } else {
    socket.emit(SOCKET_EVENTS.error, {
      code: "INTERNAL_ERROR" satisfies SocketErrorCode,
      message: "The room action could not be completed.",
    });
  }
}
