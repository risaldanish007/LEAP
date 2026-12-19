import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { io as createClient, type Socket } from "socket.io-client";
import {
  SOCKET_EVENTS,
  type RoomCreatePayload,
  type RoomState,
} from "@leap/shared";
import { RoomManager, type RoomIdentity } from "./RoomManager.js";
import { createSocketServer, type SocketServerHandle } from "./socketServer.js";

const domain = "python-dev" as const;
const profiles = new Map<string, RoomIdentity>();

function identity(index: number): RoomIdentity {
  return {
    userId: `20000000-0000-4000-8000-${index.toString().padStart(12, "0")}`,
    username: `SocketPlayer${index}`,
    level: index,
    domain,
  };
}

function waitForEvent(
  socket: Socket,
  eventName: string,
  predicate: (payload: unknown) => boolean = () => true,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, onEvent);
      reject(new Error(`Timed out waiting for ${eventName}.`));
    }, 2_000);
    const onEvent = (payload: unknown) => {
      if (!predicate(payload)) return;
      clearTimeout(timeout);
      socket.off(eventName, onEvent);
      resolve(payload);
    };
    socket.on(eventName, onEvent);
  });
}

function isRoomState(payload: unknown): payload is RoomState {
  return (
    typeof payload === "object" && payload !== null && "players" in payload
  );
}

async function connectClient(url: string, user: RoomIdentity): Promise<Socket> {
  const socket = createClient(url, {
    auth: { token: user.userId },
    transports: ["websocket"],
    reconnection: false,
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return socket;
}

async function createRoom(
  socket: Socket,
  options: RoomCreatePayload,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Room creation acknowledgement timed out.")),
      2_000,
    );
    const onError = (error: unknown) => {
      clearTimeout(timeout);
      reject(new Error(`Room creation failed: ${JSON.stringify(error)}`));
    };
    socket.once(SOCKET_EVENTS.error, onError);
    socket.emit(
      SOCKET_EVENTS.roomCreate,
      options,
      (result: { code: string }) => {
        clearTimeout(timeout);
        socket.off(SOCKET_EVENTS.error, onError);
        if (result?.code) resolve(result.code);
        else reject(new Error("Room creation did not return a room code."));
      },
    );
  });
}

describe("Socket.IO room lifecycle integration", () => {
  const clients: Socket[] = [];
  let handle: SocketServerHandle | undefined;
  let httpServer: ReturnType<typeof createServer> | undefined;

  afterEach(async () => {
    clients.splice(0).forEach((socket) => socket.disconnect());
    await handle?.close();
    handle = undefined;
    if (httpServer?.listening) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    httpServer = undefined;
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

  it.each([2, 4, 6] as const)(
    "broadcasts correct seat membership in a %i-player room",
    async (size) => {
      profiles.clear();
      const users = Array.from({ length: size + 1 }, (_, index) =>
        identity(size * 10 + index),
      );
      users.forEach((user) => profiles.set(user.userId, user));
      let codeNumber = 0;
      const manager = new RoomManager({
        generateCode: () => `${codeNumber++ === 0 ? "R" : "S"}${size}ABCD`,
        reconnectGraceSeconds: 0.01,
        codeCooldownMinutes: 0,
      });
      httpServer = createServer();
      handle = createSocketServer({
        httpServer,
        clientOrigin: "http://localhost",
        roomManager: manager,
        idleCleanupIntervalMs: null,
        verifyToken: async (token) =>
          profiles.has(token) ? { userId: token } : null,
        loadProfile: async (userId) => {
          const user = profiles.get(userId);
          return user
            ? {
                username: user.username,
                level: user.level,
                domain: user.domain,
              }
            : null;
        },
      });
      await new Promise<void>((resolve) =>
        httpServer!.listen(0, "127.0.0.1", resolve),
      );
      const address = httpServer.address();
      if (!address || typeof address === "string")
        throw new Error("No ephemeral port was assigned.");
      const url = `http://127.0.0.1:${address.port}`;
      for (const user of users) clients.push(await connectClient(url, user));

      const options: RoomCreatePayload = {
        mode: "type-battle",
        size,
        timerSeconds: 30,
      };
      const hostSocket = clients[0];
      const code = await createRoom(hostSocket, options);
      expect(code).toBe(`R${size}ABCD`);
      for (let index = 1; index < size; index += 1) {
        const snapshot = waitForEvent(
          clients[index],
          SOCKET_EVENTS.roomState,
          (payload) =>
            isRoomState(payload) && payload.players.length === index + 1,
        );
        clients[index].emit(SOCKET_EVENTS.roomJoin, { code });
        await snapshot;
      }

      const duplicateCreateError = waitForEvent(
        hostSocket,
        SOCKET_EVENTS.error,
        (payload) =>
          typeof payload === "object" &&
          payload !== null &&
          "code" in payload &&
          payload.code === "ALREADY_IN_ROOM",
      );
      hostSocket.emit(SOCKET_EVENTS.roomCreate, options);
      await expect(duplicateCreateError).resolves.toMatchObject({
        message: "You are already in a room. Leave it first.",
      });

      const hostLeft = waitForEvent(hostSocket, SOCKET_EVENTS.roomLeft);
      const remainingSnapshot = waitForEvent(
        clients[1],
        SOCKET_EVENTS.roomState,
        (payload) =>
          isRoomState(payload) && payload.players.length === size - 1,
      );
      hostSocket.emit(SOCKET_EVENTS.roomLeave, {});
      await hostLeft;
      const snapshot = (await remainingSnapshot) as RoomState;
      expect(snapshot.players.map((player) => player.userId)).toEqual(
        users.slice(1, size).map((user) => user.userId),
      );
      expect(snapshot.hostId).toBe(users[1].userId);
      expect(manager.getRoomForUser(users[0].userId)).toBeNull();

      const newCode = await createRoom(hostSocket, options);
      expect(newCode).not.toBe(code);
      const returnedToOldRoom = waitForEvent(
        hostSocket,
        SOCKET_EVENTS.roomState,
        (payload) => isRoomState(payload) && payload.code === code,
      );
      const leftNewRoom = waitForEvent(hostSocket, SOCKET_EVENTS.roomLeft);
      hostSocket.emit(SOCKET_EVENTS.roomLeave, {});
      await leftNewRoom;
      hostSocket.emit(SOCKET_EVENTS.roomJoin, { code });
      await returnedToOldRoom;
      expect(manager.getRoomForUser(users[0].userId)?.code).toBe(code);

      for (let index = 0; index < size; index += 1) {
        clients[index].emit(SOCKET_EVENTS.roomLeave, {});
      }
    },
  );

  it("expires a disconnected host seat and closes an idle room over real sockets", async () => {
    profiles.clear();
    const users = [identity(90), identity(91)];
    users.forEach((user) => profiles.set(user.userId, user));
    const manager = new RoomManager({
      generateCode: () => "Z9Y8X7",
      reconnectGraceSeconds: 0.02,
    });
    httpServer = createServer();
    handle = createSocketServer({
      httpServer,
      clientOrigin: "http://localhost",
      roomManager: manager,
      idleCleanupIntervalMs: null,
      verifyToken: async (token) =>
        profiles.has(token) ? { userId: token } : null,
      loadProfile: async (userId) => {
        const user = profiles.get(userId);
        return user
          ? { username: user.username, level: user.level, domain: user.domain }
          : null;
      },
    });
    await new Promise<void>((resolve) =>
      httpServer!.listen(0, "127.0.0.1", resolve),
    );
    const address = httpServer.address();
    if (!address || typeof address === "string")
      throw new Error("No ephemeral port was assigned.");
    clients.push(
      await connectClient(`http://127.0.0.1:${address.port}`, users[0]),
    );
    clients.push(
      await connectClient(`http://127.0.0.1:${address.port}`, users[1]),
    );
    const options: RoomCreatePayload = {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    };
    const code = await createRoom(clients[0], options);
    const joinedState = waitForEvent(
      clients[1],
      SOCKET_EVENTS.roomState,
      (payload) => isRoomState(payload) && payload.players.length === 2,
    );
    clients[1].emit(SOCKET_EVENTS.roomJoin, { code });
    await joinedState;

    const passedHost = waitForEvent(
      clients[1],
      SOCKET_EVENTS.roomState,
      (payload) => isRoomState(payload) && payload.hostId === users[1].userId,
    );
    clients[0].disconnect();
    await passedHost;
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[1].userId]);
    expect(manager.getRoomForUser(users[0].userId)).toBeNull();

    const closed = waitForEvent(clients[1], SOCKET_EVENTS.roomClosed);
    manager.cleanupIdleRooms(Date.now() + 30 * 60_000);
    expect(await closed).toEqual({ reason: "idle" });
    expect(manager.getRoom(code)).toBeNull();
  });
});
