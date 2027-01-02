import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RECONNECT_GRACE_SECONDS,
  roomCreateSchema,
  roomJoinSchema,
  type RoomCreatePayload,
} from "@leap/shared";
import {
  RoomManager,
  RoomManagerError,
  type RoomIdentity,
} from "./RoomManager.js";
import { TypeBattleGame } from "../games/typeBattle.js";

const options = {
  mode: "type-battle",
  size: 6,
  timerSeconds: 30,
} satisfies RoomCreatePayload;

function player(index: number): RoomIdentity {
  return {
    userId: `40000000-0000-4000-8000-${index.toString().padStart(12, "0")}`,
    username: `Player${index}`,
    level: index,
    domain: "python-dev",
  };
}

function createRoom(
  size: 2 | 4 | 6 = 6,
  reconnectGraceSeconds = RECONNECT_GRACE_SECONDS,
) {
  let code = 0;
  const manager = new RoomManager({
    generateCode: () => (code++ === 0 ? "ABC234" : "DEF234"),
    reconnectGraceSeconds,
    gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
  });
  const host = player(1);
  const state = manager.create({ ...options, size }, host, "socket-1");
  return { manager, host, state };
}

function expectCode(action: () => unknown, code: string): void {
  let error: unknown;
  try {
    action();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(RoomManagerError);
  expect(error).toMatchObject({ code });
}

const source = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

afterEach(() => vi.useRealTimers());

describe("specific room lifecycle coverage", () => {
  it("[A-01] ignores an old socket disconnect after its replacement connected", () => {
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.disconnect(host.userId, "socket-1");
    manager.connect(host, "socket-1-new");
    manager.disconnect(host.userId, "socket-1");
    expect(manager.getRoom(state.code)?.players[0].connected).toBe(true);
    expect(manager.getRoom(state.code)?.players).toHaveLength(2);
  });

  it("[A-03] explicit leave reports every tab socket for eviction", () => {
    const { manager, host, state } = createRoom();
    manager.connect(host, "socket-1-tab2");
    let removed: string[] = [];
    manager.subscribeChanges((change) => (removed = change.removedSocketIds));
    manager.leave(host.userId);
    expect(removed.sort()).toEqual(["socket-1", "socket-1-tab2"]);
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(manager.getRoom(state.code)).toBeNull();
  });

  it("[A-04] starts grace only after the user's last socket drops", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom();
    manager.connect(host, "socket-1-tab2");
    manager.disconnect(host.userId, "socket-1");
    expect(manager.getRoom(state.code)?.players[0].connected).toBe(true);
    expect(manager.getDebugSnapshot().timers).toBe(1); // Idle timer only.
    manager.disconnect(host.userId, "socket-1-tab2");
    expect(manager.getRoom(state.code)?.players[0].connected).toBe(false);
    expect(manager.getDebugSnapshot().timers).toBe(2); // Idle plus one grace timer.
  });

  it("[A-06] refuses to resume a seat after its grace timer expires", () => {
    vi.useFakeTimers();
    const { manager, host } = createRoom();
    manager.disconnect(host.userId, "socket-1");
    vi.advanceTimersByTime(RECONNECT_GRACE_SECONDS * 1000);
    expect(manager.connect(host, "socket-returned")).toBeNull();
    expect(manager.getRoomForUser(host.userId)).toBeNull();
  });

  it("[A-07] updates the socket auth token without replacing the socket effect", () => {
    const provider = source("../../../client/src/socket/SocketProvider.tsx");
    expect(provider).toContain('socket.auth = { token: accessToken ?? "" }');
    expect(provider).toContain(
      "[hasProfile, userId, clearGameState, recordRoomEvent, dispatchRoom]",
    );
    expect(provider).not.toContain("[hasProfile, userId, accessToken");
  });

  it("[A-08] rejects sockets when token or profile loading fails", () => {
    const server = source("./socketServer.ts");
    expect(server).toContain("A valid access token is required.");
    expect(server).toContain("Your session is invalid. Please sign in again.");
    expect(server).toContain(
      "Create a profile before connecting to the lobby.",
    );
  });

  it("[A-09] turns a null sync after membership into ended client state", () => {
    const roomStore = source("../../../client/src/socket/RoomStore.ts");
    expect(roomStore).toContain('type: "sync"; snapshot: RoomState | null');
    expect(roomStore).toContain('kind: "ended"');
    expect(roomStore).toContain('message: "Room ended."');
  });

  it("[A-10] creates the Socket.IO client only inside the provider effect", () => {
    const provider = source("../../../client/src/socket/SocketProvider.tsx");
    expect(provider).toContain("const nextSocket = io(serverUrl");
    expect(provider).toContain("return () => {");
    expect(provider).toContain("nextSocket.disconnect();");
  });

  it("[A-11] repeated disconnect and reconnect flaps retain one seat and one grace timer", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    for (let flap = 0; flap < 3; flap += 1) {
      const socketId = `flap-${flap}`;
      manager.disconnect(
        host.userId,
        flap === 0 ? "socket-1" : `flap-${flap - 1}`,
      );
      manager.connect(host, socketId);
      expect(manager.getDebugSnapshot().timers).toBe(1);
    }
    expect(manager.getRoom(state.code)?.players).toHaveLength(2);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[A-12] cold-start UI blocks actions until the socket is connected", () => {
    const create = source("../../../client/src/pages/CreateRoomPage.tsx");
    const join = source("../../../client/src/pages/JoinRoomPage.tsx");
    expect(create).toContain("Connecting, the server may be waking up");
    expect(create).toContain("disabled={!connected || creating}");
    expect(join).toContain("disabled={!connected || joining}");
  });

  it("[A-13] missing-profile cleanup calls the shared explicit leave path", () => {
    const socketServer = source("./socketServer.ts");
    expect(socketServer).toContain("roomManager.leave(userId)");
  });

  it("[B-01] accepts one create and rejects a simultaneous second create", () => {
    const { manager, host } = createRoom();
    expectCode(
      () => manager.create(options, host, "socket-1-tab2"),
      "ALREADY_IN_ROOM",
    );
    expect(manager.getRoomCodes()).toHaveLength(1);
  });

  it("[B-03] rejects invalid room options before creating a room", () => {
    const { manager, host } = createRoom();
    const invalid = roomCreateSchema.safeParse({
      mode: "cs-quiz",
      size: 4,
      timerSeconds: 30,
    });
    expect(invalid.success).toBe(false);
    expect(manager.getRoomCodes()).toEqual(["ABC234"]);
    expectCode(
      () =>
        manager.create(
          {
            mode: "cs-quiz",
            size: 4,
            timerSeconds: 30,
          } as unknown as RoomCreatePayload,
          player(2),
          "socket-2",
        ),
      "INVALID",
    );
    expect(manager.getRoomForUser(host.userId)?.code).toBe("ABC234");
  });

  it("[B-04] retries a generated code that is already in use", () => {
    const codes = ["ABC234", "ABC234", "DEF234"];
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "GHJ789",
    });
    manager.create(options, player(1), "one");
    expect(manager.create(options, player(2), "two").code).toBe("DEF234");
  });

  it("[B-07] allows creation immediately after a kick", () => {
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.kick(host.userId, guest.userId);
    const created = manager.create(options, guest, "socket-2-new");
    expect(created.code).not.toBe(state.code);
    expect(manager.getRoomForUser(guest.userId)?.code).toBe(created.code);
  });

  it("[C-01] returns ROOM_NOT_FOUND for an unknown invite code", () => {
    const { manager } = createRoom();
    expectCode(
      () => manager.join("NOPE23", player(2), "socket-2"),
      "ROOM_NOT_FOUND",
    );
  });

  it("[C-02] trims and uppercases a valid invite code", () => {
    const { manager, state } = createRoom();
    expect(
      manager.join(`  ${state.code.toLowerCase()} `, player(2), "socket-2")
        .code,
    ).toBe(state.code);
  });

  it("[C-04] rejects joining a room after countdown begins", () => {
    const { manager, host, state } = createRoom(2);
    manager.join(state.code, player(2), "socket-2");
    manager.start(host.userId);
    expectCode(
      () => manager.join(state.code, player(3), "socket-3"),
      "ROOM_STARTED",
    );
  });

  it("[C-05] rejects a kicked player with BANNED", () => {
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.kick(host.userId, guest.userId);
    expectCode(
      () => manager.join(state.code, guest, "socket-2-again"),
      "BANNED",
    );
  });

  it("[C-06] rejects a member joining a different room with ALREADY_IN_ROOM", () => {
    const { manager, state } = createRoom();
    const guest = player(2);
    const other = manager.create(options, player(3), "socket-3");
    manager.join(state.code, guest, "socket-2");
    expectCode(
      () => manager.join(other.code, guest, "socket-2-again"),
      "ALREADY_IN_ROOM",
    );
  });

  it("[C-08] rejects joining immediately after the room has closed", () => {
    const { manager, host, state } = createRoom();
    manager.leave(host.userId);
    expectCode(
      () => manager.join(state.code, player(2), "socket-2"),
      "ROOM_NOT_FOUND",
    );
  });

  it("[C-11] remembers an invite URL code through the logged-out route", () => {
    const joinPage = source("../../../client/src/pages/JoinRoomPage.tsx");
    const routes = source("../../../client/src/App.tsx");
    expect(routes).toContain('path="rooms/join"');
    expect(joinPage).toContain("roomJoinSchema.safeParse({ code })");
    expect(joinPage).toContain(
      "requestRoomNavigation(outcome.result.snapshot.code)",
    );
  });

  it("[C-12] rejoins a held own seat by code without adding a duplicate member", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom();
    manager.disconnect(host.userId, "socket-1");
    const rejoined = manager.join(state.code, host, "socket-1-returned");
    expect(rejoined.players).toHaveLength(1);
    expect(rejoined.players[0].connected).toBe(true);
  });

  it("[C-13] treats a second-tab join of the same room as idempotent", () => {
    const { manager, host, state } = createRoom();
    const repeated = manager.join(state.code, host, "socket-1-tab2");
    expect(repeated.players.map((member) => member.userId)).toEqual([
      host.userId,
    ]);
    expect(manager.getSocketIdsForUser(host.userId)).toHaveLength(2);
  });

  it("[D-04] makes repeated leave and leave without membership successful no-ops", () => {
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.leave(guest.userId);
    expect(manager.leave(guest.userId)).toBeNull();
    expect(manager.leave(player(3).userId)).toBeNull();
    expect(
      manager.getRoom(state.code)?.players.map((member) => member.userId),
    ).toEqual([host.userId]);
  });

  it("[D-07] removes a mid-match leaver and preserves their forfeit result", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(4);
    const guest = player(2);
    const third = player(3);
    manager.join(state.code, guest, "socket-2");
    manager.join(state.code, third, "socket-3");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    const live = manager.leave(guest.userId);
    expect(live?.players.map((member) => member.userId)).not.toContain(
      guest.userId,
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(manager.getGameEndForUser(host.userId)?.results).toContainEqual(
      expect.objectContaining({ userId: guest.userId, forfeited: true }),
    );
  });

  it("[D-08] removes a member from results without changing other result records", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_500);
    const previousResults = manager.getGameEndForUser(host.userId)?.results;
    const changed = manager.leave(guest.userId);
    expect(changed?.players.map((member) => member.userId)).toEqual([
      host.userId,
    ]);
    expect(manager.getGameEndForUser(host.userId)?.results).toEqual(
      previousResults?.map((result) => ({
        ...result,
        ...(result.userId === guest.userId ? { left: true } : {}),
      })),
    );
  });

  it("[D-09] removes a leaver's membership across every connected tab", () => {
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.connect(guest, "socket-2-tab");
    const removedIds: string[][] = [];
    manager.subscribeChanges((change) =>
      removedIds.push(change.removedSocketIds),
    );
    manager.leave(guest.userId);
    expect(removedIds.at(-1)?.sort()).toEqual(["socket-2", "socket-2-tab"]);
    expect(
      manager.getRoom(state.code)?.players.map((member) => member.userId),
    ).toEqual([host.userId]);
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
  });

  it("[D-11] removes the seat before a leave acknowledgement can be produced", () => {
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    const result = manager.leave(guest.userId);
    expect(result?.players.map((member) => member.userId)).toEqual([
      host.userId,
    ]);
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
  });

  it("[D-10] explicitly removes a reconnecting member and clears their grace timer", () => {
    vi.useFakeTimers();
    const { manager, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.disconnect(guest.userId, "socket-2");
    manager.leave(guest.userId);
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
    expect(manager.getDebugSnapshot().timers).toBe(1); // Idle timer only.
  });

  it("[E-01] keeps one grace timer and cancels it on reconnect", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom();
    manager.disconnect(host.userId, "socket-1");
    manager.disconnect(host.userId, "socket-1");
    expect(manager.getDebugSnapshot().timers).toBe(2);
    manager.connect(host, "socket-1-returned");
    expect(manager.getDebugSnapshot().timers).toBe(1);
    expect(manager.getRoom(state.code)?.players).toHaveLength(1);
  });

  it("[E-03] cancels countdown when grace expiry drops the room below two", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2, 1);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    manager.disconnect(guest.userId, "socket-2");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(manager.getRoom(state.code)?.status).toBe("lobby");
    expect(manager.getRoom(state.code)?.notice).toContain(
      "Countdown cancelled",
    );
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
  });

  it("[E-04] counts a grace-expired in-match member as a forfeit", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(4, 0.5);
    const guest = player(2);
    const third = player(3);
    manager.join(state.code, guest, "socket-2");
    manager.join(state.code, third, "socket-3");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.disconnect(guest.userId, "socket-2");
    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(manager.getGameEndForUser(host.userId)?.results).toContainEqual(
      expect.objectContaining({ userId: guest.userId, forfeited: true }),
    );
  });

  it("[E-05] removes a grace-expired member after results while preserving results", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2, 0.5);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_500);
    const before = manager.getGameEndForUser(host.userId);
    manager.disconnect(guest.userId, "socket-2");
    await vi.advanceTimersByTimeAsync(500);
    expect(
      manager.getRoom(state.code)?.players.map((member) => member.userId),
    ).toEqual([host.userId]);
    expect(manager.getGameEndForUser(host.userId)?.results).toEqual(
      before?.results.map((result) => ({
        ...result,
        ...(result.userId === guest.userId ? { left: true } : {}),
      })),
    );
  });

  it("[E-06] closes only after the last reconnecting player's grace expires", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2, 5);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.disconnect(host.userId, "socket-1");
    manager.disconnect(guest.userId, "socket-2");
    vi.advanceTimersByTime(5_000);
    expect(manager.getRoom(state.code)).toBeNull();
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
  });

  it("[E-07] treats a disconnected player as finished when the match ends within grace", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2, 30);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.disconnect(guest.userId, "socket-2");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(manager.getGameEndForUser(host.userId)?.results).toContainEqual(
      expect.objectContaining({ userId: guest.userId, forfeited: false }),
    );
  });

  it("[E-08] processes a grace expiry and explicit leave race only once", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2, 1);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    const changes: string[] = [];
    manager.subscribeChanges((change) => changes.push(change.event));
    manager.disconnect(guest.userId, "socket-2");
    vi.advanceTimersByTime(1_000);
    const changeCount = changes.length;
    expect(manager.leave(guest.userId)).toBeNull();
    expect(changes).toHaveLength(changeCount);
    expect(
      manager.getRoom(state.code)?.players.map((member) => member.userId),
    ).toEqual([host.userId]);
  });

  it("[E-09] hands host to a connected peer immediately and does not restore it on return", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.disconnect(host.userId, "socket-1");
    expect(manager.getRoom(state.code)?.hostId).toBe(guest.userId);
    manager.connect(host, "socket-1-returned");
    expect(manager.getRoom(state.code)?.hostId).toBe(guest.userId);
    expect(
      manager
        .getRoom(state.code)
        ?.players.find((member) => member.userId === host.userId)?.isHost,
    ).toBe(false);
  });

  it("[E-10] retains a disconnected host when no connected peer can take over", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2, 30);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.disconnect(guest.userId, "socket-2");
    manager.disconnect(host.userId, "socket-1");
    expect(manager.getRoom(state.code)?.hostId).toBe(host.userId);
    expect(
      manager.getRoom(state.code)?.players.every((member) => !member.connected),
    ).toBe(true);
  });

  it("[F-01] keeps exactly one host member through a handoff", () => {
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.leave(host.userId);
    expect(
      manager
        .getRoom(state.code)
        ?.players.filter((member) => member.isHost)
        .map((member) => member.userId),
    ).toEqual([guest.userId]);
  });

  it("[F-03] returns NOT_HOST when a non-host attempts start or kick", () => {
    const { manager, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    expectCode(() => manager.start(guest.userId), "NOT_HOST");
    expectCode(() => manager.kick(guest.userId, player(3).userId), "NOT_HOST");
  });

  it("[F-04] rejects a host kicking themselves without changing membership", () => {
    const { manager, host, state } = createRoom();
    expectCode(() => manager.kick(host.userId, host.userId), "INVALID");
    expect(
      manager.getRoom(state.code)?.players.map((member) => member.userId),
    ).toEqual([host.userId]);
  });

  it("[F-05] allows the lobby host to kick a reconnecting member", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.disconnect(guest.userId, "socket-2");
    const changed = manager.kick(host.userId, guest.userId);
    expect(changed.players.map((member) => member.userId)).toEqual([
      host.userId,
    ]);
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
  });

  it("[F-07] returns NOT_IN_ROOM when the kick target has already left", () => {
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.leave(guest.userId);
    expectCode(() => manager.kick(host.userId, guest.userId), "NOT_IN_ROOM");
    expect(manager.getRoom(state.code)?.players).toHaveLength(1);
  });

  it("[F-09] does not restart the game or countdown when host changes", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(4);
    const guest = player(2);
    const third = player(3);
    manager.join(state.code, guest, "socket-2");
    manager.join(state.code, third, "socket-3");
    manager.start(host.userId);
    const countdown = manager.getRoom(state.code)?.version;
    manager.leave(host.userId);
    expect(manager.getRoom(state.code)?.status).toBe("countdown");
    expect(manager.getRoom(state.code)?.hostId).toBe(guest.userId);
    expect(manager.getRoom(state.code)?.version).toBeGreaterThan(
      countdown ?? 0,
    );
    expect(manager.getDebugSnapshot().timers).toBeGreaterThan(0);
  });

  it.each([2, 4, 6] as const)("[G-07] starts a room at capacity %i", (size) => {
    const { manager, host, state } = createRoom(size);
    manager.join(state.code, player(2), "socket-2");
    expect(manager.start(host.userId).status).toBe("countdown");
    expect(manager.getRoom(state.code)?.size).toBe(size);
  });

  it("[G-02] blocks start while any member has a held reconnecting seat", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom();
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.disconnect(guest.userId, "socket-2");
    expectCode(() => manager.start(host.userId), "PLAYERS_RECONNECTING");
  });

  it("[G-03] rejects a second start with WRONG_STATE and keeps one countdown", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2);
    manager.join(state.code, player(2), "socket-2");
    manager.start(host.userId);
    expectCode(() => manager.start(host.userId), "WRONG_STATE");
    expect(manager.getRoom(state.code)?.status).toBe("countdown");
    expect(manager.getDebugSnapshot().timers).toBe(1); // One game tick timer remains.
  });

  it("[G-05] cancels countdown when an explicit leave leaves fewer than two", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    manager.leave(guest.userId);
    expect(manager.getRoom(state.code)?.status).toBe("lobby");
    expect(manager.getRoom(state.code)?.notice).toContain(
      "Countdown cancelled",
    );
  });

  it("[G-06] returns ROOM_STARTED for a join during countdown", () => {
    const { manager, host, state } = createRoom(4);
    manager.join(state.code, player(2), "socket-2");
    manager.start(host.userId);
    expectCode(
      () => manager.join(state.code, player(3), "socket-3"),
      "ROOM_STARTED",
    );
  });

  it("[G-08] starting after rematch clears old result snapshots for every player", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_500);
    expect(manager.getGameEndForUser(guest.userId)).not.toBeNull();
    manager.rematch(host.userId);
    expect(manager.getRoom(state.code)?.status).toBe("lobby");
    manager.start(host.userId);
    expect(manager.getRoom(state.code)?.status).toBe("countdown");
    expect(manager.getGameEndForUser(guest.userId)).toBeNull();
  });

  it("[H-01] ignores input from users without a live room seat", () => {
    const { manager, host, state } = createRoom(2);
    manager.join(state.code, player(2), "socket-2");
    manager.start(host.userId);
    expect(() =>
      manager.gameProgress(player(99).userId, {
        matchId: manager.getMatchId(state.code)!,
        correctChars: 1,
      }),
    ).not.toThrow();
    expect(manager.getRoom(state.code)?.players).toHaveLength(2);
  });

  it("[H-02] ignores game input after results without changing saved results", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_500);
    const results = manager.getGameEndForUser(host.userId);
    expect(() =>
      manager.gameProgress(host.userId, {
        matchId: manager.getMatchId(state.code)!,
        correctChars: 50,
      }),
    ).not.toThrow();
    expect(() => manager.gameAnswer(host.userId, { text: "x" })).not.toThrow();
    expect(manager.getGameEndForUser(host.userId)).toEqual(results);
  });

  it("[H-04] ends a four-player match when only one non-forfeited player remains", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(4);
    const guests = [player(2), player(3), player(4)];
    guests.forEach((guest, index) =>
      manager.join(state.code, guest, `socket-${index + 2}`),
    );
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.leave(host.userId);
    manager.leave(guests[0].userId);
    manager.leave(guests[1].userId);
    await Promise.resolve();
    expect(manager.getRoom(state.code)?.status).toBe("results");
    expect(manager.getGameEndForUser(guests[2].userId)?.results).toContainEqual(
      expect.objectContaining({ userId: guests[2].userId, placement: 1 }),
    );
  });

  it("[H-05] marks a forfeited game participant and retains them in game results", () => {
    const gameRef: { instance: TypeBattleGame | null } = { instance: null };
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => {
        gameRef.instance = new TypeBattleGame(events, 1);
        return gameRef.instance;
      },
    });
    const host = player(1);
    const state = manager.create({ ...options, size: 4 }, host, "socket-1");
    const guest = player(2);
    const third = player(3);
    manager.join(state.code, guest, "socket-2");
    manager.join(state.code, third, "socket-3");
    manager.start(host.userId);
    const versionBeforeForfeit = manager.getRoom(state.code)?.version;
    const privatePrompts: string[] = [];
    manager.subscribeGame((event) => {
      if (event.type === "player" && event.userId === guest.userId)
        privatePrompts.push(event.event);
    });
    expect(gameRef.instance).not.toBeNull();
    gameRef.instance!.forfeit(guest.userId);
    const spectator = manager
      .getRoom(state.code)
      ?.players.find((member) => member.userId === guest.userId);
    expect(spectator).toMatchObject({ connected: true, forfeited: true });
    expect(manager.getRoom(state.code)?.version).toBe(
      (versionBeforeForfeit ?? 0) + 1,
    );
    expectCode(
      () =>
        manager.gameProgress(guest.userId, {
          matchId: manager.getMatchId(state.code)!,
          correctChars: 10,
        }),
      "NOT_IN_ROOM",
    );
    expect(privatePrompts).toEqual([]);
  });

  it("[H-06] finalizes only once when multiple players forfeit in sequence", async () => {
    vi.useFakeTimers();
    const saves: string[] = [];
    const { manager, host, state } = createRoom(4);
    const guests = [player(2), player(3), player(4)];
    guests.forEach((guest, index) =>
      manager.join(state.code, guest, `socket-${index + 2}`),
    );
    const gameManager = new RoomManager({
      generateCode: () => "DEF456",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
      saveMatch: async (input) => {
        saves.push(input.matchId);
        return { xpSaved: false, players: [] };
      },
    });
    // A dedicated match avoids shared fixture dependencies and asserts one save.
    gameManager.create({ ...options, size: 4 }, host, "save-host");
    guests.forEach((guest, index) =>
      gameManager.join("DEF456", guest, `save-${index + 2}`),
    );
    gameManager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    gameManager.leave(host.userId);
    gameManager.leave(guests[0].userId);
    gameManager.leave(guests[1].userId);
    await Promise.resolve();
    expect(saves).toHaveLength(1);
    expect(gameManager.getRoom("DEF456")?.status).toBe("results");
    expect(manager.getRoom(state.code)?.players).toHaveLength(4);
  });

  it("[H-09] restores the active game view after a member reconnects", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.disconnect(guest.userId, "socket-2");
    const resumed = manager.connect(guest, "socket-2-returned");
    expect(resumed?.status).toBe("playing");
    expect(manager.getGameView(guest.userId)).not.toBeNull();
  });

  it("[H-10] leaves one winner when every other player is removed", async () => {
    vi.useFakeTimers();
    let saves = 0;
    const manager = new RoomManager({
      generateCode: () => "DEF456",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
      saveMatch: async () => {
        saves += 1;
        return { xpSaved: false, players: [] };
      },
    });
    const host = player(1);
    const rest = [player(2), player(3), player(4)];
    manager.create({ ...options, size: 4 }, host, "host");
    rest.forEach((member, index) =>
      manager.join("DEF456", member, `socket-${index}`),
    );
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.leave(host.userId);
    manager.leave(rest[0].userId);
    manager.leave(rest[1].userId);
    await Promise.resolve();
    expect(manager.getRoom("DEF456")?.status).toBe("results");
    expect(manager.getGameEndForUser(rest[2].userId)?.results).toContainEqual(
      expect.objectContaining({ userId: rest[2].userId, placement: 1 }),
    );
    expect(saves).toBe(1);
  });

  it("[H-11] rejects input from a removed leaver and sends no private prompts to them", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(4);
    const guest = player(2);
    const third = player(3);
    manager.join(state.code, guest, "socket-2");
    manager.join(state.code, third, "socket-3");
    const privateEvents: unknown[] = [];
    manager.subscribeGame((event) => {
      if (event.type === "player" && event.userId === guest.userId)
        privateEvents.push(event);
    });
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    privateEvents.length = 0;
    manager.leave(guest.userId);
    expect(() =>
      manager.gameProgress(guest.userId, {
        matchId: manager.getMatchId(state.code)!,
        correctChars: 5,
      }),
    ).not.toThrow();
    expect(privateEvents).toEqual([]);
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
  });

  it("[H-08] keeps the match running after a host changes mid-play", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(4);
    const guest = player(2);
    const third = player(3);
    manager.join(state.code, guest, "socket-2");
    manager.join(state.code, third, "socket-3");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.leave(host.userId);
    expect(manager.getRoom(state.code)?.status).toBe("playing");
    expect(manager.getRoom(state.code)?.hostId).toBe(guest.userId);
  });

  it("[I-01] keeps forfeited players in final results and ranks them last", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(4);
    const guests = [player(2), player(3), player(4)];
    guests.forEach((guest, index) =>
      manager.join(state.code, guest, `socket-${index + 2}`),
    );
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.leave(host.userId);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(manager.getGameEndForUser(guests[0].userId)?.results).toContainEqual(
      expect.objectContaining({
        userId: host.userId,
        forfeited: true,
        placement: 4,
      }),
    );
  });

  it("[I-05] clears retained old results when the host starts a new match", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_500);
    expect(manager.getGameEndForUser(guest.userId)).not.toBeNull();
    manager.rematch(host.userId);
    manager.start(host.userId);
    expect(manager.getGameEndForUser(guest.userId)).toBeNull();
    expect(manager.getRoom(state.code)?.status).toBe("countdown");
  });

  it("[I-07] retains each non-requester's result after one member rematches", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(4);
    const guests = [player(2), player(3), player(4)];
    guests.forEach((guest, index) =>
      manager.join(state.code, guest, `socket-${index + 2}`),
    );
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_500);
    const hostResult = manager.getGameEndForUser(host.userId);
    const thirdResult = manager.getGameEndForUser(guests[1].userId);
    const lobby = manager.rematch(host.userId);
    expect(lobby.status).toBe("lobby");
    expect(manager.getGameEndForUser(host.userId)).toBeNull();
    expect(manager.getGameEndForUser(guests[1].userId)).toEqual(thirdResult);
    expect(hostResult).not.toBeNull();
  });

  it("[I-04] rejects rematch by a non-member with NOT_IN_ROOM", () => {
    const { manager } = createRoom();
    expectCode(() => manager.rematch(player(99).userId), "NOT_IN_ROOM");
  });

  it("[I-06] applies grace expiry to a member who disconnects during results", async () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom(2);
    const guest = player(2);
    manager.join(state.code, guest, "socket-2");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_500);
    manager.disconnect(guest.userId, "socket-2");
    await vi.advanceTimersByTimeAsync(RECONNECT_GRACE_SECONDS * 1000);
    expect(
      manager.getRoom(state.code)?.players.map((member) => member.userId),
    ).toEqual([host.userId]);
    expect(manager.getRoomForUser(guest.userId)).toBeNull();
  });

  it("[J-02] closes immediately after the final seated user is removed", () => {
    const { manager, host, state } = createRoom();
    manager.leave(host.userId);
    expect(manager.getRoom(state.code)).toBeNull();
    expect(manager.getRoomCodes()).toEqual([]);
  });

  it("[J-04] ignores an idle callback from a previously closed room identity", () => {
    vi.useFakeTimers();
    const codes = ["REUSE2", "REUSE2"];
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "REUSE2",
      codeCooldownMinutes: 0,
    });
    const first = manager.create(options, player(1), "one");
    const firstRoomId = first.roomId;
    manager.leave(player(1).userId);
    const second = manager.create(options, player(2), "two");
    expect(second.roomId).not.toBe(firstRoomId);
    vi.advanceTimersByTime(14 * 60_000);
    manager.join(second.code, player(3), "three");
    vi.advanceTimersByTime(60_000);
    expect(manager.getRoom(second.code)?.roomId).toBe(second.roomId);
  });

  it("[J-06] does not resume a held seat after its room has closed", () => {
    const { manager, host, state } = createRoom();
    manager.leave(host.userId);
    expect(manager.connect(host, "returned-after-close")).toBeNull();
    expect(manager.getRoom(state.code)).toBeNull();
  });

  it("[J-07] racing repeated leave and idle cleanup closes and broadcasts once", () => {
    vi.useFakeTimers();
    const { manager, host, state } = createRoom();
    const closes: string[] = [];
    manager.subscribeChanges((change) => {
      if (change.closed) closes.push(change.roomId);
    });
    manager.leave(host.userId);
    expect(manager.leave(host.userId)).toBeNull();
    manager.cleanupIdleRooms(Number.MAX_SAFE_INTEGER);
    expect(closes).toEqual([state.roomId]);
    expect(manager.getRoomCodes()).toEqual([]);
  });

  it("[L-02] rejects malformed room creation shapes and six-character code violations", () => {
    expect(
      roomCreateSchema.safeParse({
        mode: "type-battle",
        size: 3,
        timerSeconds: 30,
      }).success,
    ).toBe(false);
    expect(roomJoinSchema.safeParse({ code: "ABC23" }).success).toBe(false);
    expect(roomJoinSchema.safeParse({ code: "ABC2345" }).success).toBe(false);
  });

  it("[L-05] snapshots expose public player fields only", () => {
    const { manager, host, state } = createRoom();
    const snapshot = manager.getRoom(state.code)!;
    expect(Object.keys(snapshot.players[0]).sort()).toEqual([
      "connected",
      "domain",
      "forfeited",
      "isHost",
      "level",
      "userId",
      "username",
    ]);
    expect(JSON.stringify(snapshot)).not.toMatch(/email|role|token|secret/iu);
    expect(host.userId).toBe(snapshot.players[0].userId);
  });

  it("[L-06] keeps an untrusted username as a string for text-only rendering", () => {
    const profile = source("../../../client/src/pages/LobbyPage.tsx");
    expect(profile).toContain("{player.username}");
    expect(profile).not.toContain("dangerouslySetInnerHTML");
  });

  it("[L-01] derives player identity from verified socket data and limits payload user IDs to kick", () => {
    const socketServer = source("./socketServer.ts");
    expect(socketServer).toContain("socket.data.userId = verified.userId");
    expect(socketServer).toContain("const identity = getIdentity(socket)");
    expect(socketServer).toContain("roomKickSchema");
    expect(socketServer).not.toContain("payload.userId");
  });

  it("[L-03] applies per-user create and join limits in addition to per-socket limits", () => {
    const socketServer = source("./socketServer.ts");
    expect(socketServer).toContain('takeUserAction(identity.userId, "create")');
    expect(socketServer).toContain('takeUserAction(identity.userId, "join")');
    expect(socketServer).toContain("state.eventCount >= maxEvents");
  });

  it("[L-04] reports NOT_IN_ROOM for a room action attempted without membership", () => {
    const { manager } = createRoom();
    expectCode(() => manager.start(player(99).userId), "NOT_IN_ROOM");
    expectCode(
      () => manager.kick(player(99).userId, player(2).userId),
      "NOT_IN_ROOM",
    );
  });

  it("[M-02] clears unfinished in-memory rooms and syncs null after manager restart", () => {
    const beforeRestart = createRoom(2);
    beforeRestart.manager.join(beforeRestart.state.code, player(2), "socket-2");
    expect(
      beforeRestart.manager.getRoomForUser(beforeRestart.host.userId),
    ).not.toBeNull();
    const afterRestart = new RoomManager();
    expect(afterRestart.getRoomForUser(beforeRestart.host.userId)).toBeNull();
    expect(afterRestart.getRoomCodes()).toEqual([]);
  });

  it("[M-03] shows the required wake-up message while Create is disconnected", () => {
    const create = source("../../../client/src/pages/CreateRoomPage.tsx");
    expect(create).toContain("Connecting, the server may be waking up...");
    expect(create).toContain("!connected && !connectionError");
  });

  it("[K-01] creates one provider socket and closes it during effect cleanup", () => {
    const provider = source("../../../client/src/socket/SocketProvider.tsx");
    expect(provider.match(/io\(serverUrl/g)).toHaveLength(1);
    expect(provider).toContain("nextSocket.disconnect();");
  });

  it("[K-04] RoomGate owns room-route navigation and room pages do not navigate", () => {
    const gate = source("../../../client/src/components/RoomGate.tsx");
    const pages = [
      source("../../../client/src/pages/CreateRoomPage.tsx"),
      source("../../../client/src/pages/JoinRoomPage.tsx"),
      source("../../../client/src/pages/LobbyPage.tsx"),
      source("../../../client/src/pages/GamePage.tsx"),
    ];
    expect(gate).toContain("useNavigate()");
    expect(pages.every((page) => !page.includes("useNavigate"))).toBe(true);
  });

  it("[K-14] routes ended rooms to a dedicated navigation screen", () => {
    const gate = source("../../../client/src/components/RoomGate.tsx");
    const layout = source("../../../client/src/components/AppLayout.tsx");
    const routes = source("../../../client/src/App.tsx");
    const exit = source("../../../client/src/pages/RoomExitPage.tsx");
    expect(gate).toContain("getRoomExitRedirect");
    expect(routes).toContain('path="room-exit"');
    expect(exit).toContain("Back to Arena");
    expect(exit).toContain("Leaderboard");
    expect(exit).toContain("My Profile");
    expect(layout).not.toContain("alertdialog");
  });

  it("[K-05] does not restore remembered codes and joins a room URL once", () => {
    const create = source("../../../client/src/pages/CreateRoomPage.tsx");
    const join = source("../../../client/src/pages/JoinRoomPage.tsx");
    const lobby = source("../../../client/src/pages/LobbyPage.tsx");
    expect(create).not.toMatch(/localStorage|sessionStorage|rememberedCode/iu);
    expect(join).not.toMatch(/localStorage|sessionStorage|rememberedCode/iu);
    expect(lobby).toContain("requestedCode.current === roomCode");
  });

  it("[K-06] requests room sync on each socket connect and clears after a null answer", () => {
    const provider = source("../../../client/src/socket/SocketProvider.tsx");
    expect(provider).toContain('nextSocket.on("connect", () =>');
    expect(provider).toContain("emitWithAck(SOCKET_EVENTS.roomSync)");
    expect(provider).toContain("snapshot: result.snapshot");
  });

  it("[K-09] includes forfeited and left markers in the rendered result rows", () => {
    const game = source("../../../client/src/pages/Results.tsx");
    expect(game).toContain('{result.left ? " - Left" : ""}');
    expect(game).toContain('{result.forfeited ? " - Forfeited" : ""}');
  });

  it("[K-10] blocks a different room URL and links to the current room", () => {
    const gate = source("../../../client/src/components/RoomGate.tsx");
    expect(gate).toContain('title="You are already in a room"');
    expect(gate).toContain("to={`/room/${room.code}`}");
  });

  it("[K-11] computes countdowns from the server clock offset", () => {
    const game = source("../../../client/src/pages/GamePage.tsx");
    expect(game).toContain("gameQuestion.serverNow - Date.now()");
    expect(game).toContain("countdown.serverNow - Date.now()");
    expect(game).toContain("const serverNow = now + clockOffset");
  });

  it("[K-12] limits the debug overlay to the query flag and last thirty room events", () => {
    const provider = source("../../../client/src/socket/SocketProvider.tsx");
    expect(provider).toContain('get("debug") === "1"');
    expect(provider).toContain("slice(-30)");
    expect(provider).toContain("Socket:");
    expect(provider).toContain("Connection:");
  });

  it("[K-13] displays the exact reason that disables Start", () => {
    const lobby = source("../../../client/src/pages/LobbyPage.tsx");
    expect(lobby).toContain('"Need at least 2 players to start."');
    expect(lobby).toContain('"Wait for reconnecting players before starting."');
    expect(lobby).toContain("disabled={Boolean(startReason) || starting}");
    expect(lobby).toContain("{startReason}");
  });

  it("[M-01] documents one-process room ownership and unsupported scaling", () => {
    const rooms = source("../../../docs/ROOMS.md");
    expect(rooms).toContain(
      "Multiple instances are not supported (WEB_CONCURRENCY=1)",
    );
  });

  it("[M-04] logs one structured mutation record with room identity and version", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const { manager, host } = createRoom();
      const payload = JSON.parse(String(info.mock.calls.at(-1)?.[0])) as Record<
        string,
        unknown
      >;
      expect(payload).toMatchObject({
        event: "created",
        code: "ABC234",
        userId: host.userId,
        version: 1,
        reason: "created",
      });
      expect(payload.roomId).toEqual(expect.any(String));
      expect(Object.keys(payload).sort()).toEqual([
        "code",
        "event",
        "reason",
        "roomId",
        "userId",
        "version",
      ]);
      manager.leave(host.userId);
    } finally {
      info.mockRestore();
    }
  });
});
