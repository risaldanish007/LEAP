// @vitest-environment jsdom
import { createServer } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { io as createClient, type Socket } from "socket.io-client";
import type { RoomActionAck, RoomCreatePayload, RoomState } from "@leap/shared";
import { SOCKET_EVENTS } from "@leap/shared";
import {
  RoomManager,
  type RoomIdentity,
} from "../../server/src/rooms/RoomManager.js";
import { createSocketServer } from "../../server/src/rooms/socketServer.js";

const auth = vi.hoisted(() => ({ current: "" }));

vi.mock("./auth/AuthContext.js", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    session: {
      access_token: auth.current,
      user: { id: auth.current },
    },
    profile: { username: `Player-${auth.current.slice(-2)}` },
    loading: false,
    error: null,
    emailVerified: true,
    refreshProfile: async () => undefined,
  }),
}));

vi.mock("./lib/supabase.js", () => ({ supabase: { auth: {} } }));

const makeIdentity = (number: number): RoomIdentity => ({
  userId: `30000000-0000-4000-8000-${String(number).padStart(12, "0")}`,
  username: `Player-${number}`,
  level: number,
  domain: "python-dev",
});

const host = makeIdentity(1);
const guest = makeIdentity(2);
const secondHost = makeIdentity(3);
const identities = new Map(
  [host, guest, secondHost].map((user) => [user.userId, user]),
);

let httpServer: ReturnType<typeof createServer> | null = null;
let closeSocketServer: (() => Promise<void>) | null = null;
const clients: Socket[] = [];

function GuestLobbyWhenSynced({
  useSocket,
  LobbyPage,
}: {
  useSocket: () => { room: RoomState | null };
  LobbyPage: ComponentType;
}) {
  const { room } = useSocket();
  return room ? <LobbyPage /> : <p>Waiting for room sync</p>;
}

function NavigateToJoin() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate("/rooms/join")}>
      Join another room
    </button>
  );
}

async function connect(url: string, user: RoomIdentity): Promise<Socket> {
  const socket = createClient(url, {
    auth: { token: user.userId },
    transports: ["websocket"],
    reconnection: false,
  });
  clients.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return socket;
}

function createRoom(
  socket: Socket,
  payload: RoomCreatePayload,
): Promise<RoomActionAck<{ code: string; snapshot: RoomState }>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Create acknowledgement timed out.")),
      2_000,
    );
    socket.emit(
      SOCKET_EVENTS.roomCreate,
      payload,
      (ack: RoomActionAck<{ code: string; snapshot: RoomState }>) => {
        clearTimeout(timeout);
        resolve(ack);
      },
    );
  });
}

function joinRoom(
  socket: Socket,
  code: string,
): Promise<RoomActionAck<{ snapshot: RoomState }>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Join acknowledgement timed out.")),
      2_000,
    );
    socket.emit(
      SOCKET_EVENTS.roomJoin,
      { code },
      (ack: RoomActionAck<{ snapshot: RoomState }>) => {
        clearTimeout(timeout);
        resolve(ack);
      },
    );
  });
}

beforeEach(() => {
  auth.current = host.userId;
});

afterEach(async () => {
  cleanup();
  for (const socket of clients.splice(0)) socket.disconnect();
  if (closeSocketServer) await closeSocketServer();
  closeSocketServer = null;
  if (httpServer?.listening)
    await new Promise<void>((resolve) => httpServer?.close(() => resolve()));
  httpServer = null;
  vi.resetModules();
  vi.unstubAllEnvs();
});

describe("rendered room lobby with a real room server", () => {
  it("does not rejoin a guest from the stale lobby route after a real leave", async () => {
    const roomCodes = ["A2R2M3", "B2R2M3"];
    const manager = new RoomManager({
      generateCode: () => roomCodes.shift() ?? "C2R2M3",
    });
    let joinCommits = 0;
    manager.subscribeChanges((change) => {
      if (change.event === "joined") joinCommits += 1;
    });
    httpServer = createServer();
    const handle = createSocketServer({
      httpServer,
      clientOrigin: window.location.origin,
      roomManager: manager,
      idleCleanupIntervalMs: null,
      profileCheckIntervalMs: null,
      verifyToken: async (token) =>
        identities.has(token) ? { userId: token } : null,
      loadProfile: async (userId) => {
        const user = identities.get(userId);
        return user
          ? { username: user.username, level: user.level, domain: user.domain }
          : null;
      },
    });
    closeSocketServer = handle.close;
    await new Promise<void>((resolve) =>
      httpServer?.listen(0, "127.0.0.1", resolve),
    );
    const address = httpServer.address();
    if (!address || typeof address === "string")
      throw new Error("No test server port was assigned.");
    const url = `http://127.0.0.1:${address.port}`;
    const hostActions = await connect(url, host);
    const created = await createRoom(hostActions, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(created).toMatchObject({ ok: true, code: "A2R2M3" });

    vi.stubEnv("VITE_SERVER_URL", url);
    const [{ SocketProvider }, { RoomGate }, { LobbyPage }, { useSocket }] =
      await Promise.all([
        import("./socket/SocketProvider.js"),
        import("./components/RoomGate.js"),
        import("./pages/LobbyPage.js"),
        import("./socket/SocketProvider.js"),
      ]);

    const guestSocket = await connect(url, guest);
    const joined = await joinRoom(guestSocket, "A2R2M3");
    expect(joined).toMatchObject({
      ok: true,
      snapshot: {
        players: [{ userId: host.userId }, { userId: guest.userId }],
      },
    });
    expect(joinCommits).toBe(1);
    const hostState: { snapshot: RoomState | null } = { snapshot: null };
    hostActions.on(SOCKET_EVENTS.roomState, (snapshot: RoomState) => {
      hostState.snapshot = snapshot;
    });

    auth.current = guest.userId;
    render(
      <SocketProvider>
        <MemoryRouter initialEntries={["/room/A2R2M3"]}>
          <Routes>
            <Route element={<RoomGate />}>
              <Route
                path="/room/:code"
                element={
                  <GuestLobbyWhenSynced
                    useSocket={useSocket}
                    LobbyPage={LobbyPage}
                  />
                }
              />
              <Route
                path="/room-exit"
                element={<h1>You have left the room</h1>}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </SocketProvider>,
    );
    expect(
      await screen.findByRole("heading", { name: "Room A2R2M3" }),
    ).toBeTruthy();
    expect(await screen.findByText(host.username)).toBeTruthy();
    expect(await screen.findByText(guest.username)).toBeTruthy();
    const staleJoinState = manager.getRoom("A2R2M3");
    expect(staleJoinState?.players.map((player) => player.userId)).toEqual([
      host.userId,
      guest.userId,
    ]);

    screen.getByRole("button", { name: "Leave room" }).click();
    expect(
      await screen.findByRole("heading", { name: "You have left the room" }),
    ).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(joinCommits).toBe(1);
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
    expect(screen.queryByText(guest.username)).toBeNull();
    expect(hostState.snapshot?.players.map((player) => player.userId)).toEqual([
      host.userId,
    ]);

    if (!hostActions.id) throw new Error("Host socket did not connect.");
    const hostServerSocket = handle.io.sockets.sockets.get(hostActions.id);
    expect(hostServerSocket).toBeTruthy();
    if (staleJoinState)
      hostServerSocket?.emit(SOCKET_EVENTS.roomState, staleJoinState);
    await waitFor(() => expect(screen.queryByText(guest.username)).toBeNull());

    const guestActions = await connect(url, guest);
    const retry = await createRoom(guestActions, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(retry).toMatchObject({ ok: true, code: "B2R2M3" });
  });

  it.each([
    { name: "the same room", code: "A2R2M3" },
    { name: "a different room", code: "B2R2M3" },
  ])(
    "lets a guest leave and rejoin $name from the rendered join page",
    async ({ code: targetCode }) => {
      const roomCodes = ["A2R2M3", "B2R2M3"];
      const manager = new RoomManager({
        generateCode: () => roomCodes.shift() ?? "C2R2M3",
      });
      let guestJoinCommits = 0;
      manager.subscribeChanges((change) => {
        if (change.event === "joined" && change.userId === guest.userId)
          guestJoinCommits += 1;
      });
      httpServer = createServer();
      const handle = createSocketServer({
        httpServer,
        clientOrigin: window.location.origin,
        roomManager: manager,
        idleCleanupIntervalMs: null,
        profileCheckIntervalMs: null,
        verifyToken: async (token) =>
          identities.has(token) ? { userId: token } : null,
        loadProfile: async (userId) => {
          const user = identities.get(userId);
          return user
            ? {
                username: user.username,
                level: user.level,
                domain: user.domain,
              }
            : null;
        },
      });
      closeSocketServer = handle.close;
      await new Promise<void>((resolve) =>
        httpServer?.listen(0, "127.0.0.1", resolve),
      );
      const address = httpServer.address();
      if (!address || typeof address === "string")
        throw new Error("No test server port was assigned.");
      const url = `http://127.0.0.1:${address.port}`;
      const hostActions = await connect(url, host);
      const created = await createRoom(hostActions, {
        mode: "type-battle",
        size: 2,
        timerSeconds: 30,
      });
      expect(created).toMatchObject({ ok: true, code: "A2R2M3" });
      const otherHostActions = await connect(url, secondHost);
      const secondCreated = await createRoom(otherHostActions, {
        mode: "type-battle",
        size: 2,
        timerSeconds: 30,
      });
      expect(secondCreated).toMatchObject({ ok: true, code: "B2R2M3" });
      const targetHostSocket =
        targetCode === "A2R2M3" ? hostActions : otherHostActions;
      const targetHostState: { snapshot: RoomState | null } = {
        snapshot: null,
      };
      targetHostSocket.on(SOCKET_EVENTS.roomState, (snapshot: RoomState) => {
        targetHostState.snapshot = snapshot;
      });

      vi.stubEnv("VITE_SERVER_URL", url);
      const [
        { SocketProvider },
        { RoomGate },
        { JoinRoomPage },
        { LobbyPage },
      ] = await Promise.all([
        import("./socket/SocketProvider.js"),
        import("./components/RoomGate.js"),
        import("./pages/JoinRoomPage.js"),
        import("./pages/LobbyPage.js"),
      ]);
      auth.current = guest.userId;
      render(
        <SocketProvider>
          <MemoryRouter initialEntries={["/rooms/join"]}>
            <Routes>
              <Route element={<RoomGate />}>
                <Route path="/rooms/join" element={<JoinRoomPage />} />
                <Route path="/room/:code" element={<LobbyPage />} />
                <Route path="/room-exit" element={<NavigateToJoin />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </SocketProvider>,
      );

      async function submitJoin(code: string) {
        fireEvent.change(await screen.findByLabelText("Room code"), {
          target: { value: code },
        });
        await waitFor(() =>
          expect(
            screen
              .getByRole("button", { name: "Join Room" })
              .hasAttribute("disabled"),
          ).toBe(false),
        );
        fireEvent.click(screen.getByRole("button", { name: "Join Room" }));
      }

      await submitJoin("A2 R2M3");
      expect(
        await screen.findByRole("heading", { name: "Room A2R2M3" }),
      ).toBeTruthy();
      expect(manager.getRoomForUser(guest.userId)?.code).toBe("A2R2M3");
      const firstGuestSocketId = manager.getSocketIdsForUser(guest.userId)[0];
      expect(firstGuestSocketId).toBeTruthy();
      expect(
        handle.io.sockets.sockets
          .get(firstGuestSocketId ?? "")
          ?.rooms.has("A2R2M3"),
      ).toBe(true);
      const previousMembership = manager.getRoom("A2R2M3");

      fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
      expect(
        await screen.findByRole("button", { name: "Join another room" }),
      ).toBeTruthy();
      expect(manager.getRoomForUser(guest.userId)).toBeNull();
      fireEvent.click(
        screen.getByRole("button", { name: "Join another room" }),
      );
      await submitJoin(targetCode);

      expect(
        await screen.findByRole("heading", { name: `Room ${targetCode}` }),
      ).toBeTruthy();
      expect(manager.getRoomForUser(guest.userId)?.code).toBe(targetCode);
      expect(screen.getByText(guest.username)).toBeTruthy();
      const rejoinedSocketId = manager.getSocketIdsForUser(guest.userId)[0];
      expect(rejoinedSocketId).toBeTruthy();
      expect(
        handle.io.sockets.sockets
          .get(rejoinedSocketId ?? "")
          ?.rooms.has(targetCode),
      ).toBe(true);
      const authoritativePlayers = manager
        .getRoom(targetCode)
        ?.players.map((player) => player.userId);
      expect(authoritativePlayers).toContain(guest.userId);
      expect(
        targetHostState.snapshot?.players.map((player) => player.userId),
      ).toEqual(authoritativePlayers);
      expect(guestJoinCommits).toBe(2);

      const duplicateJoinSocket = await connect(url, guest);
      const [duplicateAckA, duplicateAckB] = await Promise.all([
        joinRoom(duplicateJoinSocket, targetCode),
        joinRoom(duplicateJoinSocket, targetCode),
      ]);
      expect(duplicateAckA.ok).toBe(true);
      expect(duplicateAckB.ok).toBe(true);
      expect(guestJoinCommits).toBe(2);
      expect(
        manager
          .getRoom(targetCode)
          ?.players.filter((player) => player.userId === guest.userId),
      ).toHaveLength(1);

      if (previousMembership) {
        handle.io
          .to(targetCode)
          .emit(SOCKET_EVENTS.roomState, previousMembership);
        await waitFor(() =>
          expect(
            screen.getByRole("heading", { name: `Room ${targetCode}` }),
          ).toBeTruthy(),
        );
        expect(manager.getRoomForUser(guest.userId)?.code).toBe(targetCode);
      }
    },
  );
});
