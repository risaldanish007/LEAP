import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import {
  SOCKET_EVENTS,
  type DomainId,
  roomCreateSchema,
  roomJoinSchema,
  roomLeaveSchema,
  roomRematchSchema,
  roomStartSchema,
  gameProgressRequestSchema,
  gameAnswerSchema,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SocketErrorCode,
} from "@leap/shared";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";
import {
  RoomManager,
  RoomManagerError,
  type RoomIdentity,
} from "./RoomManager.js";

interface InterServerEvents {
  "rooms:internal": () => void;
}

interface SocketProfile {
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

export function attachRoomSocketServer(
  httpServer: HttpServer,
  clientOrigin: string,
  roomManager: RoomManager,
): LeapServer {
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

      const { data: authData, error: authError } =
        await supabaseAdmin.auth.getUser(token);
      if (authError || !authData.user) {
        next(new Error("Your session is invalid. Please sign in again."));
        return;
      }

      const previousSocketId = socket.handshake.auth.previousSocketId;
      if (
        roomManager.hasConnectedPlayer(authData.user.id) &&
        !roomManager.canReplaceSocket(authData.user.id, previousSocketId)
      ) {
        next(new Error("You are already in a room."));
        return;
      }

      const { data: profile, error: profileError } = await supabaseAdmin
        .from("profiles")
        .select("username, level, domain")
        .eq("id", authData.user.id)
        .maybeSingle();

      if (profileError || !profile) {
        next(new Error("Create a profile before connecting to the lobby."));
        return;
      }

      socket.data.userId = authData.user.id;
      socket.data.profile = {
        username: profile.username,
        level: profile.level,
        domain: profile.domain,
      };
      next();
    } catch {
      next(new Error("Could not verify your session right now."));
    }
  });

  roomManager.subscribe((code) => {
    const state = roomManager.getRoom(code);
    if (state) {
      io.to(code).emit(SOCKET_EVENTS.roomState, state);
      return;
    }

    io.to(code).emit(SOCKET_EVENTS.error, {
      code: "ROOM_ENDED",
      message: "Room ended.",
    });
    io.in(code).socketsLeave(code);
  });

  roomManager.subscribeGame((event) => {
    if (event.type === "room") {
      (io.to(event.code).emit as (eventName: string, payload: unknown) => void)(
        event.event,
        event.payload,
      );
      return;
    }
    for (const connectedSocket of io.sockets.sockets.values()) {
      if (connectedSocket.data.userId === event.userId) {
        (connectedSocket.emit as (eventName: string, payload: unknown) => void)(
          event.event,
          event.payload,
        );
      }
    }
  });

  const idleCleanupTimer = setInterval(() => {
    roomManager.cleanupIdleRooms();
  }, 60_000);
  idleCleanupTimer.unref();

  io.on("connection", (socket) => {
    const identity = getIdentity(socket);
    const rateLimit: RateLimitState = {
      windowStartedAt: Date.now(),
      eventCount: 0,
    };

    try {
      const reconnectedRoom = roomManager.reconnect(
        identity,
        socket.id,
        socket.handshake.auth.previousSocketId,
      );
      if (reconnectedRoom) {
        socket.data.roomCode = reconnectedRoom.code;
        void socket.join(reconnectedRoom.code);
        socket.emit(SOCKET_EVENTS.roomState, reconnectedRoom);
        const view = roomManager.getGameView(identity.userId);
        if (view?.countdown)
          socket.emit(SOCKET_EVENTS.gameCountdown, view.countdown as never);
        if (view?.text) socket.emit(SOCKET_EVENTS.gameText, view.text as never);
        if (view?.progress)
          socket.emit(SOCKET_EVENTS.gameProgress, view.progress as never);
        if (view?.question)
          socket.emit(SOCKET_EVENTS.gameQuestion, view.question as never);
        if (view?.scores)
          socket.emit(SOCKET_EVENTS.gameScores, view.scores as never);
        if (view?.round)
          socket.emit(SOCKET_EVENTS.gameRound, view.round as never);
        if (view?.answerResult)
          socket.emit(
            SOCKET_EVENTS.gameAnswerResult,
            view.answerResult as never,
          );
      } else if (
        typeof socket.handshake.auth.previousRoomCode === "string" &&
        !roomManager.getRoomForUser(identity.userId)
      ) {
        socket.emit(SOCKET_EVENTS.error, {
          code: "ROOM_ENDED",
          message: "Room ended.",
        });
      }
    } catch (error) {
      if (error instanceof RoomManagerError) {
        socket.emit(SOCKET_EVENTS.error, {
          code: error.code,
          message: error.message,
        });
      }
      socket.disconnect(true);
    }

    socket.on(SOCKET_EVENTS.roomCreate, (payload) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        roomCreateSchema,
        payload,
      );
      if (!parsed) return;
      runRoomAction(socket, () => {
        const state = roomManager.create(parsed, identity, socket.id);
        socket.data.roomCode = state.code;
        void socket.join(state.code);
        socket.emit(SOCKET_EVENTS.roomState, state);
      });
    });

    socket.on(SOCKET_EVENTS.roomJoin, (payload) => {
      const parsed = parseIncoming(socket, rateLimit, roomJoinSchema, payload);
      if (!parsed) return;
      runRoomAction(socket, () => {
        const state = roomManager.join(parsed.code, identity, socket.id);
        socket.data.roomCode = state.code;
        void socket.join(state.code);
        socket.emit(SOCKET_EVENTS.roomState, state);
      });
    });

    socket.on(SOCKET_EVENTS.roomLeave, (payload) => {
      const parsed = parseIncoming(socket, rateLimit, roomLeaveSchema, payload);
      if (!parsed) return;
      runRoomAction(socket, () => {
        const code = socket.data.roomCode;
        if (!code) {
          throw new RoomManagerError("NOT_IN_ROOM", "You are not in a room.");
        }
        socket.data.roomCode = undefined;
        void socket.leave(code);
        roomManager.leave(identity.userId, socket.id);
      });
    });

    socket.on(SOCKET_EVENTS.roomStart, (payload) => {
      const parsed = parseIncoming(socket, rateLimit, roomStartSchema, payload);
      if (!parsed) return;
      runRoomAction(socket, () => {
        roomManager.start(identity.userId);
      });
    });

    socket.on(SOCKET_EVENTS.gameProgress, (payload) => {
      const parsed = parseIncoming(
        socket,
        rateLimit,
        gameProgressRequestSchema,
        payload,
        10,
      );
      if (!parsed) return;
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
      if (!parsed) return;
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
      if (!parsed) return;
      runRoomAction(socket, () => {
        roomManager.rematch(identity.userId);
      });
    });

    socket.on("disconnect", () => {
      roomManager.disconnect(identity.userId, socket.id);
      socket.data.roomCode = undefined;
    });
  });

  return io;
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
    if (error instanceof RoomManagerError) {
      socket.emit(SOCKET_EVENTS.error, {
        code: error.code,
        message: error.message,
      });
      return;
    }
    socket.emit(SOCKET_EVENTS.error, {
      code: "INTERNAL_ERROR" satisfies SocketErrorCode,
      message: "The room action could not be completed.",
    });
  }
}
