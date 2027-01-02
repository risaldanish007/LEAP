import { createServer } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { io as createClient, type Socket } from "socket.io-client";
import {
  SOCKET_EVENTS,
  gameProblemSchema,
  gameScoresSchema,
  type RoomActionAck,
  type RoomCreatePayload,
  type RoomState,
} from "@leap/shared";
import { TypeBattleGame } from "../games/typeBattle.js";
import { MathDuelGame, generateProblem } from "../games/mathDuel.js";
import { RoomManager, type RoomIdentity } from "./RoomManager.js";
import {
  createSocketServer,
  type CreateSocketServerOptions,
  type SocketServerHandle,
} from "./socketServer.js";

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
  timeoutMs = 2_000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, onEvent);
      reject(new Error(`Timed out waiting for ${eventName}.`));
    }, timeoutMs);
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

async function createSocketHarness(
  manager: RoomManager,
  users: RoomIdentity[],
  hooks: Pick<
    CreateSocketServerOptions,
    "joinSocketToRoom" | "leaveSocketFromRoom"
  > = {},
): Promise<{
  httpServer: ReturnType<typeof createServer>;
  handle: SocketServerHandle;
  url: string;
}> {
  users.forEach((user) => profiles.set(user.userId, user));
  const httpServer = createServer();
  const handle = createSocketServer({
    httpServer,
    clientOrigin: "http://localhost",
    roomManager: manager,
    idleCleanupIntervalMs: null,
    profileCheckIntervalMs: null,
    verifyToken: async (token) =>
      profiles.has(token) ? { userId: token } : null,
    loadProfile: async (userId) => {
      const user = profiles.get(userId);
      return user
        ? { username: user.username, level: user.level, domain: user.domain }
        : null;
    },
    ...hooks,
  });
  await new Promise<void>((resolve) =>
    httpServer.listen(0, "127.0.0.1", resolve),
  );
  const address = httpServer.address();
  if (!address || typeof address === "string")
    throw new Error("No ephemeral port was assigned.");
  return {
    httpServer,
    handle,
    url: `http://127.0.0.1:${address.port}`,
  };
}

function createRoomAcknowledgement(
  socket: Socket,
  options: RoomCreatePayload,
): Promise<RoomActionAck<{ code: string; snapshot: RoomState }>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Room creation acknowledgement timed out.")),
      2_000,
    );
    socket.emit(
      SOCKET_EVENTS.roomCreate,
      options,
      (result: RoomActionAck<{ code: string; snapshot: RoomState }>) => {
        clearTimeout(timeout);
        resolve(result);
      },
    );
  });
}

function joinAcknowledgement(
  socket: Socket,
  code: string,
): Promise<RoomActionAck<{ snapshot: RoomState }>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Room join acknowledgement timed out.")),
      2_000,
    );
    socket.emit(
      SOCKET_EVENTS.roomJoin,
      { code },
      (result: RoomActionAck<{ snapshot: RoomState }>) => {
        clearTimeout(timeout);
        resolve(result);
      },
    );
  });
}

function leaveAcknowledgement(
  socket: Socket,
): Promise<RoomActionAck<{ snapshot: RoomState | null }>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Room leave acknowledgement timed out.")),
      2_000,
    );
    socket.emit(
      SOCKET_EVENTS.roomLeave,
      {},
      (result: RoomActionAck<{ snapshot: RoomState | null }>) => {
        clearTimeout(timeout);
        resolve(result);
      },
    );
  });
}

function roomStateActionAcknowledgement(
  socket: Socket,
  event: string,
  payload: unknown,
): Promise<RoomActionAck<{ snapshot: RoomState }>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error(`${event} acknowledgement timed out.`)),
      2_000,
    );
    socket.emit(
      event,
      payload,
      (result: RoomActionAck<{ snapshot: RoomState }>) => {
        clearTimeout(timeout);
        resolve(result);
      },
    );
  });
}

function syncAcknowledgement(
  socket: Socket,
): Promise<RoomActionAck<{ snapshot: RoomState | null }>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Room sync acknowledgement timed out.")),
      2_000,
    );
    socket.emit(
      SOCKET_EVENTS.roomSync,
      (result: RoomActionAck<{ snapshot: RoomState | null }>) => {
        clearTimeout(timeout);
        resolve(result);
      },
    );
  });
}

function serverSocketHasRoom(
  handle: SocketServerHandle,
  client: Socket,
  code: string,
): boolean {
  return Boolean(
    client.id && handle.io.sockets.sockets.get(client.id)?.rooms.has(code),
  );
}

function sendActionAndDropAcknowledgement(
  socket: Socket,
  event: string,
  payload: unknown,
): Promise<void> {
  return new Promise((resolve) => {
    // Consume the real response without exposing its contents to the recovery
    // path; the caller must confirm the committed state with room:sync.
    socket.emit(event, payload, () => resolve());
  });
}

function syncRoomStateFromServer(
  socket: Socket,
): Promise<RoomActionAck<{ snapshot: RoomState | null }>> {
  return new Promise((resolve) =>
    socket.emit(
      SOCKET_EVENTS.roomSync,
      (result: RoomActionAck<{ snapshot: RoomState | null }>) =>
        resolve(result),
    ),
  );
}

async function syncAfterLostActionAcknowledgement(
  socket: Socket,
  event: string,
  payload: unknown,
): Promise<RoomActionAck<{ snapshot: RoomState | null }>> {
  await sendActionAndDropAcknowledgement(socket, event, payload);
  return syncRoomStateFromServer(socket);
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
      (result: RoomActionAck<{ code: string; snapshot: RoomState }>) => {
        clearTimeout(timeout);
        socket.off(SOCKET_EVENTS.error, onError);
        if (result.ok) resolve(result.code);
        else reject(new Error(`Room creation failed: ${result.message}`));
      },
    );
  });
}

describe("Socket.IO room lifecycle integration", () => {
  const clients: Socket[] = [];
  let handle: SocketServerHandle | undefined;
  let httpServer: ReturnType<typeof createServer> | undefined;

  it("keeps the legacy seat and accepts tagged progress after a tab refresh", async () => {
    const users = [identity(803), identity(804)];
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    try {
      const manager = new RoomManager({
        gameFactory: (_, events) => new TypeBattleGame(events, 1),
      });
      const harness = await createSocketHarness(manager, users);
      httpServer = harness.httpServer;
      handle = harness.handle;
      const host = await connectClient(harness.url, users[0]);
      const legacy = await connectClient(harness.url, users[1]);
      clients.push(host, legacy);
      const code = await createRoom(host, {
        mode: "type-battle",
        size: 2,
        timerSeconds: 30,
      });
      await joinAcknowledgement(legacy, code);
      const started = await roomStateActionAcknowledgement(
        host,
        SOCKET_EVENTS.roomStart,
        {},
      );
      if (!started.ok) throw new Error(started.message);
      const { matchId } = started.snapshot;
      vi.advanceTimersByTime(5_000);
      // The Change Game release sent the ID from the room snapshot.
      host.emit(SOCKET_EVENTS.gameProgress, { matchId, correctChars: 15 });
      await syncAcknowledgement(host);
      const rejected = waitForEvent(legacy, SOCKET_EVENTS.error);
      legacy.emit(SOCKET_EVENTS.gameProgress, { correctChars: 40 });
      expect(await rejected).toMatchObject({
        code: "INVALID",
        message: expect.stringContaining("Refresh"),
      });
      expect(legacy.connected).toBe(true);
      expect(manager.getGameView(users[1].userId)?.progress).toMatchObject({
        players: [{ correctChars: 15 }, { correctChars: 0 }],
      });
      const disconnected = waitForEvent(
        host,
        SOCKET_EVENTS.roomState,
        (state) => isRoomState(state) && state.players[1]?.connected === false,
      );
      legacy.disconnect();
      await disconnected;
      const refreshed = await connectClient(harness.url, users[1]);
      clients.push(refreshed);
      const sync = await syncAcknowledgement(refreshed);
      if (!sync.ok || !sync.snapshot) throw new Error("Missing restored seat");
      expect(sync.snapshot).toMatchObject({ code, status: "playing", matchId });
      refreshed.emit(SOCKET_EVENTS.gameProgress, {
        matchId: sync.snapshot.matchId,
        correctChars: 5,
      });
      await syncAcknowledgement(refreshed);
      await vi.advanceTimersByTimeAsync(28_000);
      expect(manager.getGameEndForUser(users[1].userId)?.results).toMatchObject(
        [
          { userId: users[0].userId, score: 15, wpm: 6 },
          { userId: users[1].userId, score: 5, wpm: 2 },
        ],
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("isolates delayed typing packets across an immediate rematch over Socket.IO", async () => {
    const users = [identity(801), identity(802)];
    // Keep network timeouts real while stepping the room's clock and tick loop.
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    try {
      const manager = new RoomManager({
        gameFactory: (_, events) => new TypeBattleGame(events, 1),
      });
      const harness = await createSocketHarness(manager, users);
      httpServer = harness.httpServer;
      handle = harness.handle;
      const host = await connectClient(harness.url, users[0]);
      const guest = await connectClient(harness.url, users[1]);
      clients.push(host, guest);
      const code = await createRoom(host, {
        mode: "type-battle",
        size: 2,
        timerSeconds: 30,
      });
      await joinAcknowledgement(guest, code);
      const first = manager.start(users[0].userId);
      vi.advanceTimersByTime(11_000);
      const previous = { correctChars: 180, matchId: first.matchId };
      host.emit(SOCKET_EVENTS.gameProgress, previous);
      await syncAcknowledgement(host);
      await vi.advanceTimersByTimeAsync(22_000);
      expect(
        manager.getGameEndForUser(users[0].userId)?.results[0],
      ).toMatchObject({
        score: 180,
        wpm: 72,
      });

      manager.rematch(users[0].userId, first.matchId);
      const second = manager.start(users[0].userId);
      vi.advanceTimersByTime(11_000);
      const errors: unknown[] = [];
      host.on(SOCKET_EVENTS.error, (error) => errors.push(error));
      host.emit(SOCKET_EVENTS.gameProgress, {
        correctChars: 10,
        matchId: second.matchId,
      });
      host.emit(SOCKET_EVENTS.gameProgress, previous);
      // Legacy clients sent only the accumulated character count.
      host.emit(SOCKET_EVENTS.gameProgress, {
        correctChars: previous.correctChars,
      });
      await syncAcknowledgement(host);
      await vi.advanceTimersByTimeAsync(22_000);
      expect(
        manager.getGameEndForUser(users[0].userId)?.results[0],
      ).toMatchObject({
        score: 10,
        wpm: 4,
      });
      expect(errors).toContainEqual(
        expect.objectContaining({ code: "INVALID" }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("broadcasts host settings and serializes competing change/start requests", async () => {
    const users = [identity(701), identity(702)];
    const manager = new RoomManager({
      gameFactory: (_, events) => new TypeBattleGame(events, 1),
    });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const host = await connectClient(harness.url, users[0]);
    const guest = await connectClient(harness.url, users[1]);
    clients.push(host, guest);
    const code = await createRoom(host, {
      mode: "type-battle",
      size: 4,
      timerSeconds: 30,
    });
    await joinAcknowledgement(guest, code);
    const original = manager.getRoom(code)!;
    const revision = () => ({
      roomId: original.roomId,
      version: manager.getRoom(code)!.version,
    });
    const quiz = { ...revision(), mode: "cs-quiz", timerSeconds: null };
    const change = SOCKET_EVENTS.roomChangeGame;
    expect(await guest.emitWithAck(change, quiz)).toMatchObject({
      ok: false,
      code: "NOT_HOST",
    });
    for (const invalid of [
      { ...quiz, size: 2 },
      { ...quiz, timerSeconds: 30 },
      { ...quiz, mode: "math-duel", timerSeconds: 60 },
    ]) {
      expect(await host.emitWithAck(change, invalid)).toMatchObject({
        ok: false,
        code: "INVALID",
      });
    }
    const update = waitForEvent(
      guest,
      SOCKET_EVENTS.roomState,
      (r) => isRoomState(r) && r.mode === "cs-quiz",
    );
    expect(await host.emitWithAck(change, quiz)).toMatchObject({ ok: true });
    expect(await update).toMatchObject({
      ...original,
      version: original.version + 1,
      mode: "cs-quiz",
      timerSeconds: null,
    });
    const expected = revision();
    const [changed, staleStart] = await Promise.all([
      host.emitWithAck(change, {
        ...expected,
        mode: "type-battle",
        timerSeconds: 120,
      }),
      host.emitWithAck(SOCKET_EVENTS.roomStart, { expected }),
    ]);
    expect(changed.ok).toBe(true);
    expect(staleStart).toMatchObject({ ok: false, code: "WRONG_STATE" });
    const [started, staleChange] = await Promise.all([
      host.emitWithAck(SOCKET_EVENTS.roomStart, { expected: revision() }),
      host.emitWithAck(change, { ...quiz, ...revision() }),
    ]);
    expect(started.snapshot).toMatchObject({
      status: "countdown",
      mode: "type-battle",
      timerSeconds: 120,
    });
    expect(staleChange).toMatchObject({ ok: false, code: "WRONG_STATE" });
  });

  it("plays Math Duel over authenticated sockets and restores a frozen opponent without countdown", async () => {
    const users = [identity(601), identity(602)];
    const manager = new RoomManager({
      gameFactory: (_mode, events) => new MathDuelGame(events, 77),
    });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const hostSocket = await connectClient(harness.url, users[0]);
    const guestSocket = await connectClient(harness.url, users[1]);
    clients.push(hostSocket, guestSocket);
    for (const size of [4, 6]) {
      const invalid = await createRoomAcknowledgement(hostSocket, {
        mode: "math-duel",
        size,
        timerSeconds: 30,
      } as RoomCreatePayload);
      expect(invalid).toMatchObject({ ok: false, code: "INVALID" });
    }
    const code = await createRoom(hostSocket, {
      mode: "math-duel",
      size: 2,
      timerSeconds: 30,
    });
    await joinAcknowledgement(guestSocket, code);
    const hostPrompt = waitForEvent(
      hostSocket,
      SOCKET_EVENTS.gameProblem,
      () => true,
      5000,
    );
    const guestPrompt = waitForEvent(
      guestSocket,
      SOCKET_EVENTS.gameProblem,
      () => true,
      5000,
    );
    await roomStateActionAcknowledgement(
      hostSocket,
      SOCKET_EVENTS.roomStart,
      {},
    );
    const [first, other] = (await Promise.all([hostPrompt, guestPrompt])).map(
      (p) => gameProblemSchema.parse(p),
    );
    expect(first.text).toBe(other.text);
    const answer = {
      matchId: first.matchId,
      problemId: first.problemId,
      attemptToken: first.attemptToken,
      text: String(generateProblem(77, 0).answer),
    };
    const invalidAnswer = waitForEvent(hostSocket, SOCKET_EVENTS.error);
    hostSocket.emit(SOCKET_EVENTS.gameAnswer, { ...answer, text: "1e2" });
    expect(await invalidAnswer).toMatchObject({ code: "INVALID" });
    await new Promise((resolve) => setTimeout(resolve, 270));
    const nextProblem = waitForEvent(hostSocket, SOCKET_EVENTS.gameProblem);
    const opponentScore = waitForEvent(guestSocket, SOCKET_EVENTS.gameScores);
    hostSocket.emit(SOCKET_EVENTS.gameAnswer, answer);
    expect(gameProblemSchema.parse(await nextProblem).problemNumber).toBe(2);
    expect(
      gameScoresSchema
        .parse(await opponentScore)
        .players.find((p) => p.userId === users[0].userId)?.points,
    ).toBe(10);
    hostSocket.emit(SOCKET_EVENTS.gameAnswer, answer);
    const freeze = waitForEvent(guestSocket, SOCKET_EVENTS.gameProblem);
    guestSocket.emit(SOCKET_EVENTS.gameAnswer, {
      matchId: other.matchId,
      problemId: other.problemId,
      attemptToken: other.attemptToken,
      text: "999999",
    });
    const frozen = gameProblemSchema.parse(await freeze);
    expect(frozen.problemId).toBe(other.problemId);
    expect(frozen.lockedUntil).toBeGreaterThan(Date.now());
    guestSocket.disconnect();
    const resumedSocket = createClient(harness.url, {
      auth: { token: users[1].userId },
      transports: ["websocket"],
      reconnection: false,
      autoConnect: false,
    });
    clients.push(resumedSocket);
    const countdowns: unknown[] = [];
    resumedSocket.on(SOCKET_EVENTS.gameCountdown, (value: unknown) =>
      countdowns.push(value),
    );
    const restored = waitForEvent(resumedSocket, SOCKET_EVENTS.gameProblem);
    const scores = waitForEvent(resumedSocket, SOCKET_EVENTS.gameScores);
    resumedSocket.connect();
    const resumed = gameProblemSchema.parse(await restored);
    expect(resumed).toMatchObject({
      problemId: frozen.problemId,
      text: frozen.text,
      attemptToken: frozen.attemptToken,
      lockedUntil: frozen.lockedUntil,
      endsAt: frozen.endsAt,
    });
    expect(gameScoresSchema.parse(await scores).players[0].points).toBe(10);
    expect(countdowns).toEqual([]);
    const ended = waitForEvent(hostSocket, SOCKET_EVENTS.gameEnd);
    await leaveAcknowledgement(resumedSocket);
    expect(await ended).toMatchObject({
      results: [
        { userId: users[0].userId, placement: 1, score: 10, wpm: null },
        { userId: users[1].userId, forfeited: true },
      ],
    });
    manager.leave(users[0].userId);
  }, 10000);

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

  it("recovers real create, join, start, rematch, and leave mutations after their acknowledgements are dropped", async () => {
    profiles.clear();
    const users = [identity(92), identity(93)];
    let now = Date.now();
    const manager = new RoomManager({
      generateCode: () => "R3CVR2",
      codeCooldownMinutes: 0,
      now: () => now,
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const hostSocket = await connectClient(harness.url, users[0]);
    const guestSocket = await connectClient(harness.url, users[1]);
    clients.push(hostSocket, guestSocket);

    const code = "R3CVR2";
    const createSync = await syncAfterLostActionAcknowledgement(
      hostSocket,
      SOCKET_EVENTS.roomCreate,
      { mode: "type-battle", size: 2, timerSeconds: 30 },
    );
    expect(createSync).toMatchObject({
      ok: true,
      snapshot: { code, hostId: users[0].userId },
    });
    expect(manager.getRoom(code)?.hostId).toBe(users[0].userId);
    expect(serverSocketHasRoom(handle, hostSocket, code)).toBe(true);

    const joinSync = await syncAfterLostActionAcknowledgement(
      guestSocket,
      SOCKET_EVENTS.roomJoin,
      { code },
    );
    expect(joinSync).toMatchObject({
      ok: true,
      snapshot: {
        code,
        players: [{ userId: users[0].userId }, { userId: users[1].userId }],
      },
    });
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual(users.map((user) => user.userId));
    expect(serverSocketHasRoom(handle, guestSocket, code)).toBe(true);

    const roomId = manager.getRoom(code)?.roomId;
    expect(roomId).toBeTruthy();
    const startSync = await syncAfterLostActionAcknowledgement(
      hostSocket,
      SOCKET_EVENTS.roomStart,
      {},
    );
    expect(startSync).toMatchObject({
      ok: true,
      snapshot: { roomId, status: "countdown" },
    });
    expect(manager.getRoom(code)?.status).toBe("countdown");
    const resultsReady = waitForEvent(hostSocket, SOCKET_EVENTS.gameEnd);
    now += 60_000;
    await resultsReady;
    expect(manager.getRoom(code)?.status).toBe("results");
    const rematchSync = await syncAfterLostActionAcknowledgement(
      hostSocket,
      SOCKET_EVENTS.roomRematch,
      {},
    );
    expect(manager.getRoom(code)?.status).toBe("lobby");
    expect(rematchSync).toMatchObject({
      ok: true,
      snapshot: { roomId, status: "lobby" },
    });

    const leaveSync = await syncAfterLostActionAcknowledgement(
      hostSocket,
      SOCKET_EVENTS.roomLeave,
      {},
    );
    expect(manager.getRoomForUser(users[0].userId)).toBeNull();
    expect(manager.getRoom(code)?.hostId).toBe(users[1].userId);
    expect(serverSocketHasRoom(handle, hostSocket, code)).toBe(false);
    expect(leaveSync).toEqual({
      ok: true,
      snapshot: null,
    });
  });

  it("removes a joining player's authoritative seat and frees them to create after explicit leave", async () => {
    profiles.clear();
    const users = [identity(101), identity(102)];
    const codes = ["A2R2M3", "B2R2M3"];
    const manager = new RoomManager({ generateCode: () => codes.shift()! });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const hostSocket = await connectClient(harness.url, users[0]);
    const guestSocket = await connectClient(harness.url, users[1]);
    clients.push(hostSocket, guestSocket);
    const code = await createRoom(hostSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(await joinAcknowledgement(guestSocket, code)).toMatchObject({
      ok: true,
      snapshot: {
        players: [{ userId: users[0].userId }, { userId: users[1].userId }],
      },
    });

    const hostAfterLeave = waitForEvent(
      hostSocket,
      SOCKET_EVENTS.roomState,
      (payload) =>
        isRoomState(payload) &&
        payload.code === code &&
        payload.players.length === 1,
    );
    expect(await leaveAcknowledgement(guestSocket)).toMatchObject({
      ok: true,
      snapshot: { code, players: [{ userId: users[0].userId }] },
    });
    await expect(hostAfterLeave).resolves.toMatchObject({
      code,
      players: [{ userId: users[0].userId }],
    });
    expect(manager.getRoomForUser(users[1].userId)).toBeNull();
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId]);
    expect(serverSocketHasRoom(handle, hostSocket, code)).toBe(true);
    expect(serverSocketHasRoom(handle, guestSocket, code)).toBe(false);

    const retry = await createRoomAcknowledgement(guestSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(retry).toMatchObject({ ok: true, code: "B2R2M3" });
    expect(manager.getRoomForUser(users[1].userId)?.code).toBe("B2R2M3");
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("allows a player to join a different room after leaving the first one", async () => {
    profiles.clear();
    const users = [identity(103), identity(104), identity(105)];
    const codes = ["A2R2M3", "B2R2M3"];
    const manager = new RoomManager({ generateCode: () => codes.shift()! });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const firstHost = await connectClient(harness.url, users[0]);
    const guest = await connectClient(harness.url, users[1]);
    const secondHost = await connectClient(harness.url, users[2]);
    clients.push(firstHost, guest, secondHost);
    const firstCode = await createRoom(firstHost, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(await joinAcknowledgement(guest, firstCode)).toMatchObject({
      ok: true,
    });
    expect(await leaveAcknowledgement(guest)).toMatchObject({ ok: true });

    const secondCode = await createRoom(secondHost, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(secondCode).toBe("B2R2M3");
    const rejoined = await joinAcknowledgement(guest, secondCode);
    expect(rejoined).toMatchObject({
      ok: true,
      snapshot: {
        code: secondCode,
        players: [{ userId: users[2].userId }, { userId: users[1].userId }],
      },
    });
    expect(manager.getRoomForUser(users[1].userId)?.code).toBe(secondCode);
    expect(
      manager.getRoom(firstCode)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId]);
    expect(serverSocketHasRoom(handle, guest, firstCode)).toBe(false);
    expect(serverSocketHasRoom(handle, guest, secondCode)).toBe(true);
  });

  it("removes all of a joining player's sockets on repeated concurrent leave requests", async () => {
    profiles.clear();
    const users = [identity(106), identity(107)];
    const manager = new RoomManager({ generateCode: () => "M2NT23" });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const hostSocket = await connectClient(harness.url, users[0]);
    const firstGuestSocket = await connectClient(harness.url, users[1]);
    const secondGuestSocket = await connectClient(harness.url, users[1]);
    clients.push(hostSocket, firstGuestSocket, secondGuestSocket);
    const code = await createRoom(hostSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(await joinAcknowledgement(firstGuestSocket, code)).toMatchObject({
      ok: true,
    });
    expect(serverSocketHasRoom(handle, firstGuestSocket, code)).toBe(true);
    expect(serverSocketHasRoom(handle, secondGuestSocket, code)).toBe(true);

    let hostSnapshotEvents = 0;
    let firstLeftEvents = 0;
    let secondLeftEvents = 0;
    hostSocket.on(SOCKET_EVENTS.roomState, (snapshot: RoomState) => {
      if (snapshot.code === code && snapshot.players.length === 1)
        hostSnapshotEvents += 1;
    });
    firstGuestSocket.on(SOCKET_EVENTS.roomLeft, () => firstLeftEvents++);
    secondGuestSocket.on(SOCKET_EVENTS.roomLeft, () => secondLeftEvents++);
    const hostSnapshot = waitForEvent(
      hostSocket,
      SOCKET_EVENTS.roomState,
      (payload) =>
        isRoomState(payload) &&
        payload.code === code &&
        payload.players.length === 1,
    );
    const [firstLeave, repeatedLeave] = await Promise.all([
      leaveAcknowledgement(firstGuestSocket),
      leaveAcknowledgement(secondGuestSocket),
    ]);
    expect(firstLeave.ok).toBe(true);
    expect(repeatedLeave.ok).toBe(true);
    expect(manager.getRoomForUser(users[1].userId)).toBeNull();
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId]);
    expect(serverSocketHasRoom(handle, firstGuestSocket, code)).toBe(false);
    expect(serverSocketHasRoom(handle, secondGuestSocket, code)).toBe(false);
    await hostSnapshot;
    expect(hostSnapshotEvents).toBe(1);
    expect(firstLeftEvents).toBe(1);
    expect(secondLeftEvents).toBe(1);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it.each([false, true])(
    "does not let a pending multi-socket join commit after that player leaves (disconnect=%s)",
    async (disconnect) => {
      profiles.clear();
      const users = [identity(108), identity(109)];
      const codes = ["RACE23", "N2XT23"];
      const manager = new RoomManager({ generateCode: () => codes.shift()! });
      let blockedSocketId = "";
      let markJoinStarted!: () => void;
      let releaseJoin!: () => void;
      const joinStarted = new Promise<void>((resolve) => {
        markJoinStarted = resolve;
      });
      const joinGate = new Promise<void>((resolve) => {
        releaseJoin = resolve;
      });
      const harness = await createSocketHarness(manager, users, {
        joinSocketToRoom: async (socket, code) => {
          if (socket.id === blockedSocketId) {
            markJoinStarted();
            await joinGate;
          }
          await socket.join(code);
        },
      });
      httpServer = harness.httpServer;
      handle = harness.handle;
      const hostSocket = await connectClient(harness.url, users[0]);
      const firstGuestSocket = await connectClient(harness.url, users[1]);
      const secondGuestSocket = await connectClient(harness.url, users[1]);
      clients.push(hostSocket, firstGuestSocket, secondGuestSocket);
      blockedSocketId = firstGuestSocket.id ?? "";
      const code = await createRoom(hostSocket, {
        mode: "type-battle",
        size: 2,
        timerSeconds: 30,
      });

      const joining = joinAcknowledgement(firstGuestSocket, code);
      await joinStarted;
      const hostAfterLeave = waitForEvent(
        hostSocket,
        SOCKET_EVENTS.roomState,
        (payload) =>
          isRoomState(payload) &&
          payload.code === code &&
          payload.players.length === 1,
      );
      let leaveAckReceived = false;
      if (disconnect) {
        const leavingTab = await connectClient(harness.url, users[1]);
        clients.push(leavingTab);
        const sender = handle.io.sockets.sockets.get(leavingTab.id!);
        if (!sender) throw new Error("Missing second tab");
        const disconnected = new Promise<void>((resolve) =>
          sender.once("disconnect", () => resolve()),
        );
        const received = new Promise<void>((resolve) =>
          sender.once(SOCKET_EVENTS.roomLeave, () => resolve()),
        );
        leavingTab.emit(SOCKET_EVENTS.roomLeave, {});
        await received;
        leavingTab.disconnect();
        await disconnected;
        const synced = syncAcknowledgement(firstGuestSocket);
        releaseJoin();
        expect(await joining).toMatchObject({ ok: true });
        expect(await synced).toEqual({ ok: true, snapshot: null });
        await hostAfterLeave;
        const reconnected = await connectClient(harness.url, users[1]);
        clients.push(reconnected);
        expect(await syncAcknowledgement(reconnected)).toEqual({
          ok: true,
          snapshot: null,
        });
        expect(serverSocketHasRoom(handle, firstGuestSocket, code)).toBe(false);
        return;
      }
      const leaving = leaveAcknowledgement(firstGuestSocket).then((ack) => {
        leaveAckReceived = true;
        return ack;
      });
      const syncing = syncAcknowledgement(firstGuestSocket);
      const leaveFinishedBeforeJoin = await Promise.race([
        Promise.all([leaving, syncing]).then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 50)),
      ]);
      expect(leaveFinishedBeforeJoin).toBe(false);
      releaseJoin();
      const [joinAck, leaveAck, syncAck] = await Promise.all([
        joining,
        leaving,
        syncing,
      ]);
      expect(leaveAckReceived).toBe(true);

      expect(joinAck).toMatchObject({ ok: true, snapshot: { code } });
      expect(leaveAck).toMatchObject({
        ok: true,
        snapshot: { code, players: [{ userId: users[0].userId }] },
      });
      expect(syncAck).toEqual({ ok: true, snapshot: null });
      await hostAfterLeave;
      expect(manager.getRoomForUser(users[1].userId)).toBeNull();
      expect(
        manager.getRoom(code)?.players.map((player) => player.userId),
      ).toEqual([users[0].userId]);
      expect(serverSocketHasRoom(handle, firstGuestSocket, code)).toBe(false);
      expect(serverSocketHasRoom(handle, secondGuestSocket, code)).toBe(false);
      expect(manager.hasConsistentMembership()).toBe(true);

      const retry = await createRoomAcknowledgement(firstGuestSocket, {
        mode: "type-battle",
        size: 2,
        timerSeconds: 30,
      });
      expect(retry).toMatchObject({ ok: true, code: "N2XT23" });
    },
  );

  it("serializes concurrent create requests from the same user while socket joining is pending", async () => {
    profiles.clear();
    const host = identity(94);
    const manager = new RoomManager({ generateCode: () => "CR8ATE" });
    let firstSocketId = "";
    let markJoinStarted!: () => void;
    let releaseJoin!: () => void;
    const joinStarted = new Promise<void>((resolve) => {
      markJoinStarted = resolve;
    });
    const joinGate = new Promise<void>((resolve) => {
      releaseJoin = resolve;
    });
    const harness = await createSocketHarness(manager, [host], {
      joinSocketToRoom: async (socket, code) => {
        if (socket.id === firstSocketId) {
          markJoinStarted();
          await joinGate;
        }
        await socket.join(code);
      },
    });
    httpServer = harness.httpServer;
    handle = harness.handle;
    const firstTab = await connectClient(harness.url, host);
    const secondTab = await connectClient(harness.url, host);
    clients.push(firstTab, secondTab);
    firstSocketId = firstTab.id ?? "";
    const options: RoomCreatePayload = {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    };

    const firstRequest = createRoomAcknowledgement(firstTab, options);
    await joinStarted;
    const overlappingRequest = createRoomAcknowledgement(secondTab, options);
    releaseJoin();
    const [firstAck, secondAck] = await Promise.all([
      firstRequest,
      overlappingRequest,
    ]);

    expect(firstAck).toMatchObject({ ok: true, code: "CR8ATE" });
    expect(secondAck).toMatchObject({
      ok: false,
      code: "ALREADY_IN_ROOM",
    });
    expect(manager.getRoomCodes()).toEqual(["CR8ATE"]);
    expect(manager.getRoom("CR8ATE")?.hostId).toBe(host.userId);
    expect(manager.getRoom("CR8ATE")?.players).toHaveLength(1);
    expect(manager.getRoomForUser(host.userId)?.code).toBe("CR8ATE");
    expect(serverSocketHasRoom(handle, firstTab, "CR8ATE")).toBe(true);
    expect(serverSocketHasRoom(handle, secondTab, "CR8ATE")).toBe(true);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("creates one match for overlapping starts and one lobby transition for overlapping rematches", async () => {
    profiles.clear();
    const users = [identity(96), identity(97)];
    let now = Date.now();
    let gameFactoryCalls = 0;
    let countdownGameEvents = 0;
    let startedRoomChanges = 0;
    let rematchRoomChanges = 0;
    const manager = new RoomManager({
      generateCode: () => "D2AM23",
      codeCooldownMinutes: 0,
      now: () => now,
      gameFactory: (_mode, events) => {
        gameFactoryCalls += 1;
        return new TypeBattleGame(events, 4);
      },
    });
    manager.subscribeGame((event) => {
      if (event.type === "room" && event.event === SOCKET_EVENTS.gameCountdown)
        countdownGameEvents += 1;
    });
    manager.subscribeChanges((change) => {
      if (change.event === "started") startedRoomChanges += 1;
      if (change.event === "rematch") rematchRoomChanges += 1;
    });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const firstHostTab = await connectClient(harness.url, users[0]);
    const secondHostTab = await connectClient(harness.url, users[0]);
    const guestSocket = await connectClient(harness.url, users[1]);
    clients.push(firstHostTab, secondHostTab, guestSocket);
    const code = await createRoom(firstHostTab, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(await joinAcknowledgement(guestSocket, code)).toMatchObject({
      ok: true,
    });

    let firstTabCountdowns = 0;
    let secondTabCountdowns = 0;
    let guestCountdowns = 0;
    firstHostTab.on(SOCKET_EVENTS.gameCountdown, () => firstTabCountdowns++);
    secondHostTab.on(SOCKET_EVENTS.gameCountdown, () => secondTabCountdowns++);
    guestSocket.on(SOCKET_EVENTS.gameCountdown, () => guestCountdowns++);
    const countdownEvents = [
      waitForEvent(firstHostTab, SOCKET_EVENTS.gameCountdown),
      waitForEvent(secondHostTab, SOCKET_EVENTS.gameCountdown),
      waitForEvent(guestSocket, SOCKET_EVENTS.gameCountdown),
    ];
    const starts = await Promise.all([
      roomStateActionAcknowledgement(firstHostTab, SOCKET_EVENTS.roomStart, {}),
      roomStateActionAcknowledgement(
        secondHostTab,
        SOCKET_EVENTS.roomStart,
        {},
      ),
    ]);

    expect(starts.filter((result) => result.ok)).toHaveLength(1);
    expect(starts.filter((result) => !result.ok)).toMatchObject([
      { code: "WRONG_STATE" },
    ]);
    expect(manager.getRoom(code)?.status).toBe("countdown");
    expect(gameFactoryCalls).toBe(1);
    expect(countdownGameEvents).toBe(1);
    expect(startedRoomChanges).toBe(1);
    expect(manager.getDebugSnapshot().timers).toBe(1);
    await Promise.all(countdownEvents);
    expect([firstTabCountdowns, secondTabCountdowns, guestCountdowns]).toEqual([
      1, 1, 1,
    ]);

    const roomId = manager.getRoom(code)?.roomId;
    const matchEnded = waitForEvent(firstHostTab, SOCKET_EVENTS.gameEnd);
    now += 60_000;
    await matchEnded;
    expect(manager.getRoom(code)?.status).toBe("results");

    const rematches = await Promise.all([
      roomStateActionAcknowledgement(
        firstHostTab,
        SOCKET_EVENTS.roomRematch,
        {},
      ),
      roomStateActionAcknowledgement(
        secondHostTab,
        SOCKET_EVENTS.roomRematch,
        {},
      ),
    ]);
    expect(rematches.map((result) => result.ok)).toEqual([true, true]);
    const rematchSnapshots = rematches.flatMap((result) =>
      result.ok ? [result.snapshot] : [],
    );
    expect(rematchSnapshots).toHaveLength(2);
    expect(rematchSnapshots[0]).toEqual(rematchSnapshots[1]);
    expect(rematchSnapshots[0]).toMatchObject({ roomId, status: "lobby" });
    expect(rematchRoomChanges).toBe(1);
    expect(gameFactoryCalls).toBe(1);
    expect(manager.getDebugSnapshot().timers).toBe(1);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("keeps kick and leave consistent when both socket requests are sent together", async () => {
    profiles.clear();
    const users = [identity(98), identity(99)];
    const manager = new RoomManager({ generateCode: () => "K2CK23" });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const hostSocket = await connectClient(harness.url, users[0]);
    const guestSocket = await connectClient(harness.url, users[1]);
    clients.push(hostSocket, guestSocket);
    const code = await createRoom(hostSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(await joinAcknowledgement(guestSocket, code)).toMatchObject({
      ok: true,
    });

    let kickedEvents = 0;
    let leftEvents = 0;
    guestSocket.on(SOCKET_EVENTS.roomKicked, () => kickedEvents++);
    guestSocket.on(SOCKET_EVENTS.roomLeft, () => leftEvents++);
    const [kickAck, leaveAck] = await Promise.all([
      roomStateActionAcknowledgement(hostSocket, SOCKET_EVENTS.roomKick, {
        userId: users[1].userId,
      }),
      leaveAcknowledgement(guestSocket),
    ]);

    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId]);
    expect(manager.getRoom(code)?.hostId).toBe(users[0].userId);
    expect(manager.getRoomForUser(users[1].userId)).toBeNull();
    expect(serverSocketHasRoom(handle, guestSocket, code)).toBe(false);
    expect(kickedEvents + leftEvents).toBe(1);
    if (kickedEvents === 1) {
      expect(kickAck).toMatchObject({ ok: true, snapshot: { code } });
      expect(leaveAck).toMatchObject({ ok: true, snapshot: null });
    } else {
      expect(kickedEvents).toBe(0);
      expect(leftEvents).toBe(1);
      expect(kickAck).toMatchObject({ ok: false, code: "NOT_IN_ROOM" });
      expect(leaveAck.ok).toBe(true);
    }
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("acknowledges failed match initialization and leaves the room startable", async () => {
    profiles.clear();
    const users = [identity(60), identity(61)];
    users.forEach((user) => profiles.set(user.userId, user));
    const manager = new RoomManager({
      generateCode: () => "ABCD23",
      gameFactory: () => {
        throw new Error("factory failed");
      },
    });
    httpServer = createServer();
    handle = createSocketServer({
      httpServer,
      clientOrigin: "http://localhost",
      roomManager: manager,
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
    const hostSocket = await connectClient(
      `http://127.0.0.1:${address.port}`,
      users[0],
    );
    const guestSocket = await connectClient(
      `http://127.0.0.1:${address.port}`,
      users[1],
    );
    clients.push(hostSocket, guestSocket);
    const code = await createRoom(hostSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    const joined = await new Promise<RoomActionAck>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Join acknowledgement timed out.")),
        2_000,
      );
      guestSocket.emit(
        SOCKET_EVENTS.roomJoin,
        { code },
        (result: RoomActionAck) => {
          clearTimeout(timeout);
          resolve(result);
        },
      );
    });
    expect(joined).toMatchObject({ ok: true });

    const start = await new Promise<RoomActionAck>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Start acknowledgement timed out.")),
        2_000,
      );
      hostSocket.emit(SOCKET_EVENTS.roomStart, {}, (result: RoomActionAck) => {
        clearTimeout(timeout);
        resolve(result);
      });
    });

    expect(start).toMatchObject({
      ok: false,
      code: "SERVER_BUSY",
      message: "Could not initialize the match. Please try again.",
    });
    expect(manager.getRoom(code)?.status).toBe("lobby");
    expect(manager.getDebugSnapshot().timers).toBe(1);
  });

  it("rolls back failed create across all tabs and allows a clean retry", async () => {
    profiles.clear();
    const host = identity(62);
    const manager = new RoomManager({ generateCode: () => "ABCD23" });
    let failSecondSocket = true;
    let secondSocketId = "";
    const harness = await createSocketHarness(manager, [host], {
      joinSocketToRoom: async (socket, code) => {
        await socket.join(code);
        if (failSecondSocket && socket.id === secondSocketId)
          throw new Error("second tab join failed after joining");
      },
    });
    httpServer = harness.httpServer;
    handle = harness.handle;
    const firstTab = await connectClient(harness.url, host);
    const secondTab = await connectClient(harness.url, host);
    clients.push(firstTab, secondTab);
    secondSocketId = secondTab.id ?? "";
    const options: RoomCreatePayload = {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    };

    const failed = await createRoomAcknowledgement(firstTab, options);
    expect(failed).toMatchObject({ ok: false, code: "SERVER_BUSY" });
    expect(manager.getRoomCodes()).toEqual([]);
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(serverSocketHasRoom(handle, firstTab, "ABCD23")).toBe(false);
    expect(serverSocketHasRoom(handle, secondTab, "ABCD23")).toBe(false);

    failSecondSocket = false;
    const retried = await createRoomAcknowledgement(firstTab, options);
    expect(retried).toMatchObject({ ok: true, code: "ABCD23" });
    expect(manager.getRoom("ABCD23")?.players).toHaveLength(1);
    expect(serverSocketHasRoom(handle, firstTab, "ABCD23")).toBe(true);
    expect(serverSocketHasRoom(handle, secondTab, "ABCD23")).toBe(true);
  });

  it("rolls back a failed join without changing existing members or host", async () => {
    profiles.clear();
    const users = [identity(63), identity(64)];
    const manager = new RoomManager({ generateCode: () => "ABCD23" });
    let failJoin = true;
    const harness = await createSocketHarness(manager, users, {
      joinSocketToRoom: async (socket, code) => {
        await socket.join(code);
        if (failJoin && socket.data.userId === users[1].userId) {
          failJoin = false;
          throw new Error("join failed after adapter membership");
        }
      },
    });
    httpServer = harness.httpServer;
    handle = harness.handle;
    const hostSocket = await connectClient(harness.url, users[0]);
    const guestSocket = await connectClient(harness.url, users[1]);
    clients.push(hostSocket, guestSocket);
    const code = await createRoom(hostSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });

    const failed = await joinAcknowledgement(guestSocket, code);
    expect(failed).toMatchObject({ ok: false, code: "SERVER_BUSY" });
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId]);
    expect(manager.getRoom(code)?.hostId).toBe(users[0].userId);
    expect(manager.getRoomForUser(users[1].userId)).toBeNull();
    expect(serverSocketHasRoom(handle, hostSocket, code)).toBe(true);
    expect(serverSocketHasRoom(handle, guestSocket, code)).toBe(false);

    const retried = await joinAcknowledgement(guestSocket, code);
    expect(retried).toMatchObject({ ok: true, snapshot: { code } });
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId, users[1].userId]);
    expect(manager.getRoom(code)?.hostId).toBe(users[0].userId);
    expect(serverSocketHasRoom(handle, guestSocket, code)).toBe(true);
  });

  it("reserves the final seat during a delayed join failure without corrupting a concurrent retry", async () => {
    profiles.clear();
    const users = [identity(65), identity(66), identity(67)];
    const manager = new RoomManager({ generateCode: () => "RACE23" });
    let signalEntered!: () => void;
    let releaseFirstJoin!: () => void;
    const firstJoinEntered = new Promise<void>((resolve) => {
      signalEntered = resolve;
    });
    const firstJoinGate = new Promise<void>((resolve) => {
      releaseFirstJoin = resolve;
    });
    const harness = await createSocketHarness(manager, users, {
      joinSocketToRoom: async (socket, code) => {
        if (socket.data.userId === users[1].userId) {
          signalEntered();
          await firstJoinGate;
          throw new Error("first join fails");
        }
        await socket.join(code);
      },
    });
    httpServer = harness.httpServer;
    handle = harness.handle;
    const hostSocket = await connectClient(harness.url, users[0]);
    const firstGuest = await connectClient(harness.url, users[1]);
    const secondGuest = await connectClient(harness.url, users[2]);
    clients.push(hostSocket, firstGuest, secondGuest);
    const code = await createRoom(hostSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });

    const firstAttempt = joinAcknowledgement(firstGuest, code);
    await firstJoinEntered;
    const concurrentAttempt = await joinAcknowledgement(secondGuest, code);
    expect(concurrentAttempt).toMatchObject({
      ok: false,
      code: "ROOM_FULL",
    });
    releaseFirstJoin();
    expect(await firstAttempt).toMatchObject({
      ok: false,
      code: "SERVER_BUSY",
    });
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId]);
    expect(manager.hasConsistentMembership()).toBe(true);

    const retried = await joinAcknowledgement(secondGuest, code);
    expect(retried).toMatchObject({ ok: true });
    expect(manager.getRoom(code)?.players).toHaveLength(2);
  });

  it("preserves a user's existing room membership when a different-room join fails", async () => {
    profiles.clear();
    const users = [identity(68), identity(69), identity(70)];
    const codes = ["FARST2", "NEXT23"];
    const manager = new RoomManager({ generateCode: () => codes.shift()! });
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const firstHost = await connectClient(harness.url, users[0]);
    const memberSocket = await connectClient(harness.url, users[1]);
    const secondHost = await connectClient(harness.url, users[2]);
    clients.push(firstHost, memberSocket, secondHost);
    const firstCode = await createRoom(firstHost, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(await joinAcknowledgement(memberSocket, firstCode)).toMatchObject({
      ok: true,
    });
    const secondCode = await createRoom(secondHost, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    // The member's second-room request must fail before touching either room.

    const failed = await joinAcknowledgement(memberSocket, secondCode);
    expect(failed).toMatchObject({ ok: false, code: "ALREADY_IN_ROOM" });
    expect(manager.getRoomForUser(users[1].userId)?.code).toBe(firstCode);
    expect(manager.getRoomForUser(users[2].userId)?.code).toBe(secondCode);
    expect(manager.getRoom(firstCode)?.hostId).toBe(users[0].userId);
    expect(serverSocketHasRoom(handle, memberSocket, firstCode)).toBe(true);
  });

  it("reports when socket cleanup after a failed join cannot be confirmed", async () => {
    profiles.clear();
    const users = [identity(71), identity(72)];
    const manager = new RoomManager({ generateCode: () => "CEAN22" });
    const harness = await createSocketHarness(manager, users, {
      joinSocketToRoom: async (socket, code) => {
        await socket.join(code);
        if (socket.data.userId === users[1].userId)
          throw new Error("join failed");
      },
      leaveSocketFromRoom: async () => {
        throw new Error("cleanup failed");
      },
    });
    httpServer = harness.httpServer;
    handle = harness.handle;
    const hostSocket = await connectClient(harness.url, users[0]);
    const guestSocket = await connectClient(harness.url, users[1]);
    clients.push(hostSocket, guestSocket);
    const code = await createRoom(hostSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });

    const failed = await joinAcknowledgement(guestSocket, code);
    expect(failed).toMatchObject({
      ok: false,
      code: "SERVER_BUSY",
      message:
        "Socket cleanup failed. The affected connection will be closed; reconnect before retrying.",
    });
    expect(manager.getRoomForUser(users[1].userId)).toBeNull();
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId]);
    expect(guestSocket.connected).toBe(false);
    expect(serverSocketHasRoom(handle, guestSocket, code)).toBe(false);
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

      const duplicate = await new Promise<RoomActionAck>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("Create ack timed out.")),
          2_000,
        );
        hostSocket.emit(
          SOCKET_EVENTS.roomCreate,
          options,
          (result: RoomActionAck) => {
            clearTimeout(timeout);
            resolve(result);
          },
        );
      });
      expect(duplicate).toMatchObject({
        ok: false,
        code: "ALREADY_IN_ROOM",
        message: "You are already in a room. Leave it first.",
      });

      const hostLeft = waitForEvent(hostSocket, SOCKET_EVENTS.roomLeft);
      const remainingSnapshot = waitForEvent(
        clients[1],
        SOCKET_EVENTS.roomState,
        (payload) =>
          isRoomState(payload) && payload.players.length === size - 1,
      );
      const leaveAck = new Promise<
        RoomActionAck<{ snapshot: RoomState | null }>
      >((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("Leave ack timed out.")),
          2_000,
        );
        hostSocket.emit(
          SOCKET_EVENTS.roomLeave,
          {},
          (result: RoomActionAck<{ snapshot: RoomState | null }>) => {
            clearTimeout(timeout);
            resolve(result);
          },
        );
      });
      expect(await leaveAck).toMatchObject({ ok: true });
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

  it("[K-07] acknowledges room actions and syncs the current snapshot", async () => {
    profiles.clear();
    const users = [identity(80), identity(81)];
    users.forEach((user) => profiles.set(user.userId, user));
    const manager = new RoomManager({
      generateCode: () => "ACK234",
      codeCooldownMinutes: 0,
    });
    httpServer = createServer();
    handle = createSocketServer({
      httpServer,
      clientOrigin: "http://localhost",
      roomManager: manager,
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
    const url = `http://127.0.0.1:${address.port}`;
    const hostSocket = await connectClient(url, users[0]);
    const guestSocket = await connectClient(url, users[1]);
    clients.push(hostSocket, guestSocket);

    const options: RoomCreatePayload = {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    };
    const code = await createRoom(hostSocket, options);
    const joined = await new Promise<RoomActionAck<{ snapshot: RoomState }>>(
      (resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("Join acknowledgement timed out.")),
          2_000,
        );
        guestSocket.emit(
          SOCKET_EVENTS.roomJoin,
          { code },
          (result: RoomActionAck<{ snapshot: RoomState }>) => {
            clearTimeout(timeout);
            resolve(result);
          },
        );
      },
    );
    expect(joined).toMatchObject({ ok: true, snapshot: { code } });

    const synced = await new Promise<
      RoomActionAck<{ snapshot: RoomState | null }>
    >((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Sync acknowledgement timed out.")),
        2_000,
      );
      hostSocket.emit(
        SOCKET_EVENTS.roomSync,
        (result: RoomActionAck<{ snapshot: RoomState | null }>) => {
          clearTimeout(timeout);
          resolve(result);
        },
      );
    });
    expect(synced).toMatchObject({
      ok: true,
      snapshot: {
        code,
        players: [{ userId: users[0].userId }, { userId: users[1].userId }],
      },
    });

    const hostTab = await connectClient(url, users[0]);
    clients.push(hostTab);
    expect(manager.getRoom(code)?.players).toHaveLength(2);
    expect(manager.getSocketIdsForUser(users[0].userId)).toHaveLength(2);

    const nonHostStart = await new Promise<
      RoomActionAck<{ snapshot: RoomState }>
    >((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Start acknowledgement timed out.")),
        2_000,
      );
      guestSocket.emit(
        SOCKET_EVENTS.roomStart,
        {},
        (result: RoomActionAck<{ snapshot: RoomState }>) => {
          clearTimeout(timeout);
          resolve(result);
        },
      );
    });
    expect(nonHostStart).toMatchObject({ ok: false, code: "NOT_HOST" });

    const kicked = waitForEvent(guestSocket, SOCKET_EVENTS.roomKicked);
    const kickAck = await new Promise<RoomActionAck<{ snapshot: RoomState }>>(
      (resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("Kick acknowledgement timed out.")),
          2_000,
        );
        hostSocket.emit(
          SOCKET_EVENTS.roomKick,
          { userId: users[1].userId },
          (result: RoomActionAck<{ snapshot: RoomState }>) => {
            clearTimeout(timeout);
            resolve(result);
          },
        );
      },
    );
    expect(kickAck).toMatchObject({
      ok: true,
      snapshot: { players: [{ userId: users[0].userId }] },
    });
    await kicked;

    const hostTabLeft = waitForEvent(hostTab, SOCKET_EVENTS.roomLeft);
    const leaveAck = await new Promise<
      RoomActionAck<{ snapshot: RoomState | null }>
    >((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Leave acknowledgement timed out.")),
        2_000,
      );
      hostSocket.emit(
        SOCKET_EVENTS.roomLeave,
        {},
        (result: RoomActionAck<{ snapshot: RoomState | null }>) => {
          clearTimeout(timeout);
          resolve(result);
        },
      );
    });
    expect(leaveAck).toMatchObject({ ok: true, snapshot: null });
    await hostTabLeft;
    expect(manager.getDebugSnapshot()).toMatchObject({
      roomCount: 0,
      roomLookups: 0,
    });
  });

  it("cleans every user socket when duplicate leave requests race", async () => {
    profiles.clear();
    const host = identity(84);
    profiles.set(host.userId, host);
    const manager = new RoomManager({
      generateCode: () => "ABCD23",
      codeCooldownMinutes: 0,
    });
    const harness = await createSocketHarness(manager, [host]);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const firstTab = await connectClient(harness.url, host);
    const secondTab = await connectClient(harness.url, host);
    clients.push(firstTab, secondTab);
    const code = await createRoom(firstTab, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(serverSocketHasRoom(handle, firstTab, code)).toBe(true);
    expect(serverSocketHasRoom(handle, secondTab, code)).toBe(true);

    const firstLeft = waitForEvent(firstTab, SOCKET_EVENTS.roomLeft);
    const secondLeft = waitForEvent(secondTab, SOCKET_EVENTS.roomLeft);
    const firstLeave = leaveAcknowledgement(firstTab);
    const duplicateLeave = leaveAcknowledgement(secondTab);
    const [firstAck, duplicateAck] = await Promise.all([
      firstLeave,
      duplicateLeave,
    ]);

    expect(firstAck.ok).toBe(true);
    expect(duplicateAck.ok).toBe(true);
    await Promise.all([firstLeft, secondLeft]);
    expect(manager.getRoom(code)).toBeNull();
    expect(serverSocketHasRoom(handle, firstTab, code)).toBe(false);
    expect(serverSocketHasRoom(handle, secondTab, code)).toBe(false);
    expect(manager.getDebugSnapshot()).toMatchObject({
      roomCount: 0,
      roomLookups: 0,
      socketLookups: 2,
    });
  });

  it("rate limits room sync across tabs and reconnects per authenticated user", async () => {
    profiles.clear();
    const users = [identity(85), identity(86)];
    const manager = new RoomManager();
    const harness = await createSocketHarness(manager, users);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const firstTab = await connectClient(harness.url, users[0]);
    const secondTab = await connectClient(harness.url, users[0]);
    const otherUser = await connectClient(harness.url, users[1]);
    clients.push(firstTab, secondTab, otherUser);
    const code = await createRoom(firstTab, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });
    expect(await joinAcknowledgement(otherUser, code)).toMatchObject({
      ok: true,
    });

    const responses = await Promise.all(
      Array.from({ length: 21 }, () => syncAcknowledgement(firstTab)),
    );
    expect(responses.filter((result) => result.ok)).toHaveLength(20);
    expect(responses.filter((result) => !result.ok)).toMatchObject([
      {
        code: "RATE_LIMITED",
        message: expect.stringContaining("too often"),
      },
    ]);
    expect(await syncAcknowledgement(secondTab)).toMatchObject({
      ok: false,
      code: "RATE_LIMITED",
    });
    expect(await syncAcknowledgement(otherUser)).toMatchObject({
      ok: true,
      snapshot: { code },
    });

    firstTab.disconnect();
    secondTab.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(manager.hasConnectedPlayer(users[0].userId)).toBe(false);
    expect(await leaveAcknowledgement(otherUser)).toMatchObject({ ok: true });
    expect(
      manager.getRoom(code)?.players.map((player) => player.userId),
    ).toEqual([users[0].userId]);

    const reconnectedTab = createClient(harness.url, {
      auth: { token: users[0].userId },
      transports: ["websocket"],
      reconnection: false,
      autoConnect: false,
    });
    clients.push(reconnectedTab);
    const resumedState = waitForEvent(
      reconnectedTab,
      SOCKET_EVENTS.roomState,
      (payload) => isRoomState(payload) && payload.code === code,
    );
    const connected = new Promise<void>((resolve, reject) => {
      reconnectedTab.once("connect", resolve);
      reconnectedTab.once("connect_error", reject);
    });
    reconnectedTab.connect();
    await connected;
    expect(await resumedState).toMatchObject({
      code,
      hostId: users[0].userId,
      players: [{ userId: users[0].userId }],
    });
    expect(await syncAcknowledgement(reconnectedTab)).toMatchObject({
      ok: false,
      code: "RATE_LIMITED",
    });
  });

  it("rejects unauthenticated connections before room sync is available", async () => {
    profiles.clear();
    const harness = await createSocketHarness(new RoomManager(), []);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const socket = createClient(harness.url, {
      transports: ["websocket"],
      reconnection: false,
    });
    clients.push(socket);

    const error = await new Promise<Error>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Expected the unauthenticated socket to fail.")),
        2_000,
      );
      socket.once("connect_error", (connectError) => {
        clearTimeout(timeout);
        resolve(connectError);
      });
    });

    expect(error.message).toContain("valid access token");
    expect(socket.connected).toBe(false);
  });

  it("keeps gameplay event handlers available while sync is limited", async () => {
    profiles.clear();
    const user = identity(87);
    class GameplayTrackingManager extends RoomManager {
      progressRequests = 0;
      answerRequests = 0;

      override gameProgress(): void {
        this.progressRequests += 1;
      }

      override gameAnswer(): void {
        this.answerRequests += 1;
      }
    }
    const manager = new GameplayTrackingManager();
    const harness = await createSocketHarness(manager, [user]);
    httpServer = harness.httpServer;
    handle = harness.handle;
    const socket = await connectClient(harness.url, user);
    clients.push(socket);

    const syncResponses = await Promise.all(
      Array.from({ length: 21 }, () => syncAcknowledgement(socket)),
    );
    expect(syncResponses.some((result) => !result.ok)).toBe(true);

    for (let request = 0; request < 10; request += 1) {
      socket.emit(SOCKET_EVENTS.gameProgress, {
        matchId: "10000000-0000-4000-8000-000000000001",
        correctChars: request,
      });
    }
    for (let request = 0; request < 10; request += 1)
      socket.emit(SOCKET_EVENTS.gameAnswer, { text: `answer-${request}` });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(manager.progressRequests).toBe(10);
    expect(manager.answerRequests).toBe(10);
  });

  it("[C-07] allows only one parallel join for the last seat", async () => {
    profiles.clear();
    const users = [identity(70), identity(71), identity(72)];
    users.forEach((user) => profiles.set(user.userId, user));
    const manager = new RoomManager({
      generateCode: () => "RACE23",
      codeCooldownMinutes: 0,
    });
    httpServer = createServer();
    handle = createSocketServer({
      httpServer,
      clientOrigin: "http://localhost",
      roomManager: manager,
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
    const url = `http://127.0.0.1:${address.port}`;
    const hostSocket = await connectClient(url, users[0]);
    const firstGuest = await connectClient(url, users[1]);
    const secondGuest = await connectClient(url, users[2]);
    clients.push(hostSocket, firstGuest, secondGuest);
    const code = await createRoom(hostSocket, {
      mode: "type-battle",
      size: 2,
      timerSeconds: 30,
    });

    const join = (socket: Socket) =>
      new Promise<RoomActionAck<{ snapshot: RoomState }>>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("Parallel join acknowledgement timed out.")),
          2_000,
        );
        socket.emit(
          SOCKET_EVENTS.roomJoin,
          { code },
          (result: RoomActionAck<{ snapshot: RoomState }>) => {
            clearTimeout(timeout);
            resolve(result);
          },
        );
      });
    const outcomes = await Promise.all([join(firstGuest), join(secondGuest)]);

    expect(outcomes.filter((result) => result.ok)).toHaveLength(1);
    expect(outcomes.filter((result) => !result.ok)).toMatchObject([
      { code: "ROOM_FULL" },
    ]);
    expect(manager.getRoom(code)?.players).toHaveLength(2);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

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
    expect(await closed).toMatchObject({
      reason: "idle",
      code,
      roomId: expect.any(String),
    });
    expect(manager.getRoom(code)).toBeNull();
  });
});
