import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LOBBY_IDLE_MINUTES,
  RECONNECT_GRACE_SECONDS,
  type RoomCreatePayload,
} from "@leap/shared";
import { gameEndSchema } from "@leap/shared";
import {
  RoomManager,
  RoomManagerError,
  assertRoomInvariants,
  type RoomIdentity,
} from "./RoomManager.js";
import type { Game, GameEvents } from "../games/Game.js";
import { TypeBattleGame } from "../games/typeBattle.js";
import { MatchSaveService, type MatchRpcClient } from "../games/saveMatch.js";

const roomOptions: RoomCreatePayload = {
  mode: "type-battle",
  size: 6,
  timerSeconds: 60,
};

const host: RoomIdentity = {
  userId: "10000000-0000-4000-8000-000000000001",
  username: "Host",
  level: 1,
  domain: "python-dev",
};

const playerTwo: RoomIdentity = {
  userId: "10000000-0000-4000-8000-000000000002",
  username: "PlayerTwo",
  level: 2,
  domain: "testing",
};

const playerThree: RoomIdentity = {
  userId: "10000000-0000-4000-8000-000000000003",
  username: "PlayerThree",
  level: 3,
  domain: "mern",
};

function makeTestGame(
  start: Game["start"],
  dispose: Game["dispose"] = () => {},
): Game {
  let finished = false;
  return {
    matchId: "20000000-0000-4000-8000-000000000001",
    start,
    dispose,
    onPlayerEvent: () => {},
    tick: () => {},
    getView: () => ({}),
    isFinished: () => finished,
    getResults: () => [],
    forfeit: () => {
      finished = true;
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("RoomManager", () => {
  it("starts a game successfully and publishes initialization events after the countdown snapshot", () => {
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) =>
        makeTestGame((_players, _options, startsAt) => {
          events.room("game:countdown", { startsAt });
        }),
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    const published: string[] = [];
    manager.subscribeChanges(({ state }) => {
      if (state) published.push(`state:${state.status}`);
    });
    manager.subscribeGame((event) => {
      if (event.type === "room") published.push(event.event);
    });

    const state = manager.start(host.userId);

    expect(state.status).toBe("countdown");
    expect(published).toEqual(["state:countdown", "game:countdown"]);
    expect(manager.getDebugSnapshot().timers).toBe(1);
  });

  it("keeps the room in lobby when the game factory throws", () => {
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: () => {
        throw new Error("factory failed");
      },
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    const before = manager.getRoom("ABC234");

    expect(() => manager.start(host.userId)).toThrow(
      "Could not initialize the match. Please try again.",
    );
    expect(manager.getRoom("ABC234")).toEqual(before);
    expect(manager.getDebugSnapshot().timers).toBe(1);
    assertRoomInvariants(manager);
  });

  it("disposes a game whose start method throws and discards its buffered events", () => {
    const dispose = vi.fn();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) =>
        makeTestGame(() => {
          events.room("game:countdown", {});
          throw new Error("start failed");
        }, dispose),
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    const gameEvents: string[] = [];
    manager.subscribeGame((event) => {
      if (event.type === "room") gameEvents.push(event.event);
    });

    expect(() => manager.start(host.userId)).toThrow(
      "Could not initialize the match. Please try again.",
    );
    expect(dispose).toHaveBeenCalledOnce();
    expect(gameEvents).toEqual([]);
    expect(manager.getRoom("ABC234")?.status).toBe("lobby");
    expect(manager.getDebugSnapshot().timers).toBe(1);
    assertRoomInvariants(manager);
  });

  it("clears a timer created by a partially initialized game", () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    let partialTimer: number | undefined;
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: () =>
        makeTestGame(
          () => {
            partialTimer = setTimeout(callback, 100);
            throw new Error("partial initialization failed");
          },
          () => {
            if (partialTimer) clearTimeout(partialTimer);
          },
        ),
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");

    expect(() => manager.start(host.userId)).toThrow(
      "Could not initialize the match. Please try again.",
    );
    vi.advanceTimersByTime(100);

    expect(callback).not.toHaveBeenCalled();
    expect(manager.getRoom("ABC234")?.status).toBe("lobby");
    expect(manager.getDebugSnapshot().timers).toBe(1);
  });

  it("allows only one of two simultaneous starts to initialize a game", async () => {
    const startGame = vi.fn();
    const factory = vi.fn(() => makeTestGame(startGame));
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: factory,
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");

    const outcomes = await Promise.allSettled([
      Promise.resolve().then(() => manager.start(host.userId)),
      Promise.resolve().then(() => manager.start(host.userId)),
    ]);

    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => outcome.status === "rejected"),
    ).toHaveLength(1);
    expect(factory).toHaveBeenCalledOnce();
    expect(startGame).toHaveBeenCalledOnce();
    expect(manager.getRoom("ABC234")?.status).toBe("countdown");
  });

  it("allows a new start attempt after initialization fails", () => {
    let attempts = 0;
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => {
        attempts += 1;
        if (attempts === 1)
          return makeTestGame(() => {
            throw new Error("first attempt failed");
          });
        return new TypeBattleGame(events, 1);
      },
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");

    expect(() => manager.start(host.userId)).toThrow(
      "Could not initialize the match. Please try again.",
    );
    expect(manager.start(host.userId).status).toBe("countdown");
    expect(attempts).toBe(2);
  });

  it("does not construct a game when a non-host attempts to start", () => {
    const factory = vi.fn(
      (_mode: string, events: GameEvents) => new TypeBattleGame(events, 1),
    );
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: factory,
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");

    expect(() => manager.start(playerTwo.userId)).toThrow(
      "Only the host can start the match.",
    );
    expect(factory).not.toHaveBeenCalled();
    expect(manager.getRoom("ABC234")?.status).toBe("lobby");
  });

  it("continues from a successful countdown into the active game", async () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");

    expect(manager.start(host.userId).status).toBe("countdown");
    await vi.advanceTimersByTimeAsync(3_100);

    expect(manager.getRoom("ABC234")?.status).toBe("playing");
  });

  it("keeps another room running when a failed initialization is disposed", async () => {
    vi.useFakeTimers();
    const codes = ["ABC234", "XYZ789"];
    const partialCallback = vi.fn();
    const dispose = vi.fn(() => clearTimeout(partialTimer));
    let partialTimer: number | undefined;
    let factoryCalls = 0;
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "DEF234",
      gameFactory: (_mode, events) => {
        factoryCalls += 1;
        if (factoryCalls === 1) {
          return makeTestGame(() => {
            partialTimer = setTimeout(partialCallback, 50);
            throw new Error("first room fails");
          }, dispose);
        }
        return new TypeBattleGame(events, 1);
      },
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.create({ ...roomOptions, size: 2 }, playerThree, "socket-three");
    manager.join(
      "XYZ789",
      { ...host, userId: "10000000-0000-4000-8000-000000000004" },
      "socket-four",
    );

    expect(() => manager.start(host.userId)).toThrow(
      "Could not initialize the match. Please try again.",
    );
    expect(manager.start(playerThree.userId).status).toBe("countdown");
    await vi.advanceTimersByTimeAsync(3_100);

    expect(manager.getRoom("ABC234")?.status).toBe("lobby");
    expect(manager.getRoom("XYZ789")?.status).toBe("playing");
    expect(dispose).toHaveBeenCalledOnce();
    expect(partialCallback).not.toHaveBeenCalled();
  });

  it("[D-02] removes a leaving host from membership, lookup, and the broadcast snapshot", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");
    let latestSnapshot: string[] = [];
    manager.subscribeChanges(({ state }) => {
      latestSnapshot = state?.players.map((player) => player.userId) ?? [];
    });

    const state = manager.leave(host.userId, "socket-host");

    expect(state?.players.map((player) => player.userId)).toEqual([
      playerTwo.userId,
      playerThree.userId,
    ]);
    expect(state?.hostId).toBe(playerTwo.userId);
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(latestSnapshot).toEqual([playerTwo.userId, playerThree.userId]);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[D-05] lets a host leaver create a new room and join a different room", () => {
    const codes = ["ABC234", "XYZ789", "DEF234"];
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "BAD234",
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");
    manager.leave(host.userId, "socket-host");

    const newRoom = manager.create(roomOptions, host, "socket-host-new");
    expect(newRoom.code).toBe("XYZ789");
    expect(newRoom.players.map((player) => player.userId)).toEqual([
      host.userId,
    ]);
    manager.leave(host.userId, "socket-host-new");
    manager.leave(playerThree.userId, "socket-three");
    manager.leave(playerTwo.userId, "socket-two");
    const roomForPlayerTwo = manager.create(
      roomOptions,
      playerTwo,
      "socket-two-new",
    );
    expect(roomForPlayerTwo.code).toBe("DEF234");
    expect(
      manager
        .join("DEF234", host, "socket-host-joined")
        .players.map((player) => player.userId),
    ).toEqual([playerTwo.userId, host.userId]);
  });

  it("[D-01] removes a leaving non-host from the exact member list and lookup", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");
    let latestSnapshot: string[] = [];
    manager.subscribeChanges(({ state }) => {
      latestSnapshot = state?.players.map((player) => player.userId) ?? [];
    });
    const state = manager.leave(playerTwo.userId, "socket-two");
    expect(state?.players.map((player) => player.userId)).toEqual([
      host.userId,
      playerThree.userId,
    ]);
    expect(manager.getRoomForUser(playerTwo.userId)).toBeNull();
    expect(latestSnapshot).toEqual([host.userId, playerThree.userId]);
    assertRoomInvariants(manager);
  });

  it("[D-03] removes a host who leaves a two-player room and keeps the remaining seat", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    let latestSnapshot: string[] = [];
    manager.subscribeChanges(({ state }) => {
      latestSnapshot = state?.players.map((player) => player.userId) ?? [];
    });
    expect(
      manager.leave(host.userId, "socket-host")?.players.map((p) => p.userId),
    ).toEqual([playerTwo.userId]);
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(manager.getRoom("ABC234")?.hostId).toBe(playerTwo.userId);
    expect(latestSnapshot).toEqual([playerTwo.userId]);
    assertRoomInvariants(manager);
  });

  it("[D-06] removes a host who leaves during countdown while the remaining players continue", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");
    manager.start(host.userId);
    let latestSnapshot: string[] = [];
    manager.subscribeChanges(({ state }) => {
      latestSnapshot = state?.players.map((player) => player.userId) ?? [];
    });
    const state = manager.leave(host.userId, "socket-host");
    expect(state?.status).toBe("countdown");
    expect(state?.players.map((player) => player.userId)).toEqual([
      playerTwo.userId,
      playerThree.userId,
    ]);
    expect(state?.hostId).toBe(playerTwo.userId);
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(latestSnapshot).toEqual([playerTwo.userId, playerThree.userId]);
    assertRoomInvariants(manager);
  });

  it("[H-08] removes a host who leaves mid-match and keeps their forfeit in final results", async () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");
    const snapshots: string[][] = [];
    const endEvents: Array<{
      results: Array<{ userId: string; forfeited: boolean }>;
    }> = [];
    manager.subscribeChanges(({ state }) => {
      if (state) snapshots.push(state.players.map((player) => player.userId));
    });
    manager.subscribeGame((event) => {
      if (event.type === "room" && event.event === "game:end") {
        endEvents.push(event.payload as (typeof endEvents)[number]);
      }
    });
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    const state = manager.leave(host.userId, "socket-host");
    expect(state?.status).toBe("playing");
    expect(state?.players.map((player) => player.userId)).toEqual([
      playerTwo.userId,
      playerThree.userId,
    ]);
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(snapshots.at(-1)).toEqual([playerTwo.userId, playerThree.userId]);
    expect(manager.getRoom("ABC234")?.status).toBe("playing");

    await vi.advanceTimersByTimeAsync(60_000);
    expect(endEvents).toHaveLength(1);
    expect(endEvents[0].results).toContainEqual(
      expect.objectContaining({ userId: host.userId, forfeited: true }),
    );
  });

  it("[E-02] removes a disconnected host after grace expiry and hands host to the next member", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");
    manager.disconnect(host.userId, "socket-host");
    vi.advanceTimersByTime(RECONNECT_GRACE_SECONDS * 1000);
    const state = manager.getRoom("ABC234");
    expect(state?.players.map((player) => player.userId)).toEqual([
      playerTwo.userId,
      playerThree.userId,
    ]);
    expect(state?.hostId).toBe(playerTwo.userId);
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[E-11] ignores a stale disconnect after a newer socket has reconnected", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host-old");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.disconnect(host.userId, "socket-host-old");
    manager.connect(host, "socket-host-new");

    expect(manager.disconnect(host.userId, "socket-host-old")).toBeNull();
    expect(manager.getRoom("ABC234")?.players[0].connected).toBe(true);
    expect(manager.getRoom("ABC234")?.hostId).toBe(playerTwo.userId);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[F-10] keeps the disconnected host while all other members reconnect", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.disconnect(playerTwo.userId, "socket-two");
    manager.disconnect(host.userId, "socket-host");
    expect(manager.getRoom("ABC234")?.hostId).toBe(host.userId);

    vi.advanceTimersByTime(RECONNECT_GRACE_SECONDS * 1000);
    expect(manager.getRoom("ABC234")).toBeNull();
    expect(manager.getRoomForUser(host.userId)).toBeNull();
    expect(manager.getRoomForUser(playerTwo.userId)).toBeNull();
  });

  it("creates rooms, joins players, and reopens a slot when a player leaves", () => {
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    const created = manager.create(roomOptions, host, "socket-host");
    expect(created.code).toBe("ABC234");
    expect(created.hostId).toBe(host.userId);
    expect(created.status).toBe("lobby");

    manager.join(created.code, playerTwo, "socket-two");
    const afterLeave = manager.leave(playerTwo.userId, "socket-two");
    expect(afterLeave?.players.map((player) => player.userId)).toEqual([
      host.userId,
    ]);

    const afterRejoin = manager.join(created.code, playerThree, "socket-three");
    expect(afterRejoin.players).toHaveLength(2);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[B-07] frees explicit leavers for an immediate create and later join", () => {
    const codes = ["ABC234", "XYZ789"];
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "DEF234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.leave(playerTwo.userId, "socket-two");
    expect(manager.getRoomForUser(playerTwo.userId)).toBeNull();

    const secondRoom = manager.create(roomOptions, playerTwo, "socket-two-new");
    expect(secondRoom.code).toBe("XYZ789");
    manager.leave(playerTwo.userId, "socket-two-new");
    expect(manager.reconnect(playerTwo, "socket-two-third")).toBeNull();
    const joinedOldRoom = manager.join("ABC234", playerTwo, "socket-two-third");
    expect(joinedOldRoom.players[1].connected).toBe(true);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[B-04] retries code collisions while rooms are open", () => {
    const codes = ["ABC234", "ABC234", "XYZ789"];
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "BAD234",
    });
    manager.create(roomOptions, host, "socket-host");
    const second = manager.create(roomOptions, playerTwo, "socket-two");
    expect(second.code).toBe("XYZ789");
  });

  it("[C-09] keeps a closed room code unavailable for its cooldown", () => {
    let now = 0;
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      now: () => now,
    });
    manager.create(roomOptions, host, "socket-host");
    manager.leave(host.userId, "socket-host");

    expect(() => manager.create(roomOptions, host, "socket-host-new")).toThrow(
      "Could not create a unique room code.",
    );
    now += 10 * 60_000;
    expect(manager.create(roomOptions, host, "socket-host-new").code).toBe(
      "ABC234",
    );
  });

  it("[B-05] rejects room creation when the concurrent room limit is reached", () => {
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      maxRooms: 1,
    });
    manager.create(roomOptions, host, "socket-host");
    expect(() => manager.create(roomOptions, playerTwo, "socket-two")).toThrow(
      "The room server is full.",
    );
    expect(manager.getRoomCodes()).toEqual(["ABC234"]);
  });

  it("[B-06] rate limits create attempts to five per user per minute", () => {
    let now = 0;
    const manager = new RoomManager({ now: () => now });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(manager.takeUserAction(host.userId, "create")).toBe(true);
    }
    expect(manager.takeUserAction(host.userId, "create")).toBe(false);
    now = 60_000;
    expect(manager.takeUserAction(host.userId, "create")).toBe(true);
  });

  it("[C-10] rate limits join attempts to ten per user per minute", () => {
    const manager = new RoomManager();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      expect(manager.takeUserAction(playerTwo.userId, "join")).toBe(true);
    }
    expect(manager.takeUserAction(playerTwo.userId, "join")).toBe(false);
  });

  it("[C-03] rejects a join when all room seats are occupied", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    const options = { ...roomOptions, size: 2 as const };
    manager.create(options, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");

    expect(() => manager.join("ABC234", playerThree, "socket-three")).toThrow(
      RoomManagerError,
    );
    expect(() => manager.join("ABC234", playerThree, "socket-three")).toThrow(
      "This room is full.",
    );
  });

  it("[B-02] rejects create and join when the user is already in a room", () => {
    const codes = ["ABC234", "XYZ789"];
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "BAD234",
    });
    manager.create(roomOptions, host, "socket-host");
    manager.create(roomOptions, playerTwo, "socket-two");

    expect(
      manager.reconnect(host, "socket-host-second-tab")?.players,
    ).toHaveLength(1);
    expect(() =>
      manager.create(roomOptions, host, "socket-host-second-tab"),
    ).toThrow("You are already in a room. Leave it first.");

    expect(() =>
      manager.join("XYZ789", host, "socket-host-second-tab"),
    ).toThrow("You are already in a room. Leave it first.");
  });

  it("[H-03] ends a two-player match immediately when one player forfeits", async () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.leave(playerTwo.userId, "socket-two");
    await Promise.resolve();
    expect(manager.getRoom("ABC234")?.status).toBe("results");
  });

  it("keeps a match running after a forfeit and awards the default win to the last player", async () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");
    const ends: unknown[] = [];
    manager.subscribeGame((event) => {
      if (event.type === "room" && event.event === "game:end")
        ends.push(event.payload);
    });
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3_100);
    manager.leave(playerTwo.userId, "socket-two");
    expect(manager.getRoom("ABC234")?.status).toBe("playing");
    manager.leave(host.userId, "socket-host");
    await Promise.resolve();
    expect(manager.getRoom("ABC234")?.status).toBe("results");
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatchObject({
      results: expect.arrayContaining([
        expect.objectContaining({ userId: host.userId, forfeited: true }),
        expect.objectContaining({ userId: playerTwo.userId, forfeited: true }),
        expect.objectContaining({ userId: playerThree.userId, placement: 1 }),
      ]),
    });
  });

  it("[I-02] marks a player who leaves from results as left in retained results", async () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create({ ...roomOptions, size: 2 }, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_500);
    expect(manager.getRoom("ABC234")?.status).toBe("results");

    manager.leave(playerTwo.userId, "socket-two");

    expect(manager.getGameEndForUser(host.userId)?.results).toContainEqual(
      expect.objectContaining({ userId: playerTwo.userId, left: true }),
    );
  });

  it("[F-02] passes host to the next-joined connected member", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");

    const state = manager.leave(host.userId, "socket-host");
    expect(state?.hostId).toBe(playerTwo.userId);
    expect(state?.players.map((player) => player.isHost)).toEqual([
      true,
      false,
    ]);
  });

  it("[D-03] closes an empty room when its last player leaves", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");

    expect(manager.leave(host.userId, "socket-host")).toBeNull();
    expect(manager.getRoom("ABC234")).toBeNull();
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[J-03] clears room timers when grace expiry closes the final seat", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.disconnect(host.userId, "socket-host");
    const changes: Array<{ closed: boolean; state: unknown }> = [];
    manager.subscribeChanges(({ closed, state }) =>
      changes.push({ closed, state }),
    );
    vi.advanceTimersByTime(RECONNECT_GRACE_SECONDS * 1000);
    expect(manager.getRoom("ABC234")).toBeNull();
    expect(changes).toEqual([{ closed: true, state: null }]);
    expect(vi.getTimerCount()).toBe(0);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[D-02] broadcasts host handoff and then room closure", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    const changes: Array<{
      state: { hostId: string; players: unknown[] } | null;
      closed: boolean;
    }> = [];
    manager.subscribeChanges(({ state, closed }) =>
      changes.push({ state, closed }),
    );
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.leave(host.userId, "socket-host");
    expect(changes.at(-1)?.state?.hostId).toBe(playerTwo.userId);
    manager.leave(playerTwo.userId, "socket-two");
    expect(changes.at(-1)?.closed).toBe(true);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[F-06] removes kicked players from snapshots and bans them for the room lifetime", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.join("ABC234", playerThree, "socket-three");
    expect(() => manager.kick(playerTwo.userId, playerThree.userId)).toThrow(
      "Only the host",
    );
    expect(() => manager.kick(host.userId, host.userId)).toThrow(
      "cannot remove yourself",
    );
    expect(() =>
      manager.kick(host.userId, "10000000-0000-4000-8000-000000000099"),
    ).toThrow("not in this room");
    const state = manager.kick(host.userId, playerTwo.userId);
    expect(state.players.map((player) => player.userId)).toEqual([
      host.userId,
      playerThree.userId,
    ]);
    expect(() => manager.join("ABC234", playerTwo, "socket-two-new")).toThrow(
      "You were removed from this room",
    );
    expect(manager.hasConsistentMembership()).toBe(true);
    expect(() => manager.kick(host.userId, playerThree.userId)).not.toThrow();
    assertRoomInvariants(manager);
  });

  it("[F-08] rejects kicks outside the lobby and clears bans on close", async () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      codeCooldownMinutes: 0,
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.kick(host.userId, playerTwo.userId);
    manager.join("ABC234", playerThree, "socket-three");
    manager.start(host.userId);
    expect(() => manager.kick(host.userId, playerThree.userId)).toThrow(
      "only be removed from the lobby",
    );
    manager.leave(host.userId, "socket-host");
    manager.leave(playerThree.userId, "socket-three");
    const newRoom = manager.create(roomOptions, host, "socket-host-new");
    expect(newRoom.code).toBe("ABC234");
    expect(
      manager.join("ABC234", playerTwo, "socket-two-new").players,
    ).toHaveLength(2);
    vi.clearAllTimers();
  });

  it("[G-01] requires two players before the host can start", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");

    expect(() => manager.start(host.userId)).toThrow(
      "Need at least 2 players to start.",
    );
  });

  it("[G-04] creates one game after the countdown completes", async () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    const statusChanges: string[] = [];
    manager.subscribe((code) => {
      statusChanges.push(manager.getRoom(code)?.status ?? "closed");
    });

    expect(() => manager.start(playerTwo.userId)).toThrow(
      "Only the host can start the match.",
    );
    const result = manager.start(host.userId);
    expect(result.status).toBe("countdown");
    expect(statusChanges).toEqual(["countdown"]);
    await vi.advanceTimersByTimeAsync(3_100);
    expect(manager.getRoom("ABC234")?.status).toBe("playing");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(manager.getRoom("ABC234")?.status).toBe("results");
    expect(statusChanges).toEqual(["countdown", "playing", "results"]);
  });

  it("[I-03] returns the room to the lobby on rematch and makes repeats idempotent", async () => {
    vi.useFakeTimers();
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");

    const initialLobby = manager.getRoom("ABC234");
    expect(manager.rematch(playerTwo.userId)).toEqual(initialLobby);
    expect(manager.getRoom("ABC234")).toEqual(initialLobby);

    const notifications: string[] = [];
    manager.subscribe((code) =>
      notifications.push(manager.getRoom(code)?.status ?? "closed"),
    );
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(63_100);
    expect(manager.getRoom("ABC234")?.status).toBe("results");

    const beforeRematchNotifications = notifications.length;
    const lobbyState = manager.rematch(playerTwo.userId);
    expect(lobbyState.status).toBe("lobby");
    expect(lobbyState.hostId).toBe(host.userId);
    expect(lobbyState.players).toHaveLength(2);
    expect(notifications).toHaveLength(beforeRematchNotifications + 1);

    expect(manager.rematch(playerTwo.userId)).toEqual(lobbyState);
    expect(manager.rematch(playerTwo.userId)).toEqual(lobbyState);
    expect(notifications).toHaveLength(beforeRematchNotifications + 1);
  });

  it("[H-07] finalizes one result payload when database retries fail", async () => {
    vi.useFakeTimers();
    const rpcCalls: string[] = [];
    const rpcClient: MatchRpcClient = {
      rpc: async () => {
        rpcCalls.push("attempt");
        return { data: null, error: { message: "database unavailable" } };
      },
    };
    const manager = new RoomManager({
      generateCode: () => "ABC234",
      gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
      saveMatch: (input) => new MatchSaveService(rpcClient).save(input),
    });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    const gameEvents: unknown[] = [];
    manager.subscribeGame((event) => {
      if (event.type === "room" && event.event === "game:end") {
        gameEvents.push(event.payload);
      }
    });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      manager.start(host.userId);
      await vi.advanceTimersByTimeAsync(63_500);
      expect(rpcCalls).toHaveLength(3);
      expect(gameEvents).toHaveLength(1);
      expect(gameEndSchema.safeParse(gameEvents[0])).toMatchObject({
        success: true,
      });
      expect(gameEvents[0]).toMatchObject({ xpSaved: false });
      expect(JSON.stringify(gameEvents[0])).not.toContain("xpAwarded");
      expect(JSON.stringify(gameEvents[0])).not.toContain("totalXp");
      expect(JSON.stringify(gameEvents[0])).not.toContain("levelAfter");
      expect(manager.getRoom("ABC234")?.status).toBe("results");
    } finally {
      errorLog.mockRestore();
    }
  });

  it("[A-05] restores the same seat when a player reconnects within grace", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    const connectionStates: Array<boolean | undefined> = [];
    manager.subscribeChanges(({ state }) => {
      connectionStates.push(
        state?.players.find((player) => player.userId === playerTwo.userId)
          ?.connected,
      );
    });
    manager.disconnect(playerTwo.userId, "socket-two");
    expect(manager.getRoom("ABC234")?.players[1].connected).toBe(false);

    vi.advanceTimersByTime(RECONNECT_GRACE_SECONDS * 1000 - 1);
    const state = manager.reconnect(playerTwo, "socket-two-new");
    vi.advanceTimersByTime(1);

    expect(state?.players).toHaveLength(2);
    expect(manager.getRoom("ABC234")?.players[1].connected).toBe(true);
    expect(connectionStates).toEqual([false, true]);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[A-02] keeps one connected member while either tab remains connected", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host-one");
    const secondTab = manager.connect(host, "socket-host-two");
    expect(secondTab?.players).toHaveLength(1);
    expect(secondTab?.players[0].connected).toBe(true);

    manager.disconnect(host.userId, "socket-host-one");
    expect(manager.getRoom("ABC234")?.players[0].connected).toBe(true);
    expect(vi.getTimerCount()).toBe(1); // The room owns its lobby idle timer.

    manager.disconnect(host.userId, "socket-host-two");
    expect(manager.getRoom("ABC234")?.players[0].connected).toBe(false);
    expect(vi.getTimerCount()).toBe(2); // Grace plus the room's idle timer.
    assertRoomInvariants(manager);
  });

  it("[E-02] removes a disconnected player after grace and broadcasts remaining members", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.disconnect(playerTwo.userId, "socket-two");
    const notifications: string[] = [];
    manager.subscribeChanges(({ state }) =>
      notifications.push(
        state?.players.map((p) => p.userId).join(",") ?? "closed",
      ),
    );

    vi.advanceTimersByTime(RECONNECT_GRACE_SECONDS * 1000);

    expect(
      manager.getRoom("ABC234")?.players.map((player) => player.userId),
    ).toEqual([host.userId]);
    expect(manager.getRoomForUser(playerTwo.userId)).toBeNull();
    expect(notifications).toContain(host.userId);
    expect(manager.hasConsistentMembership()).toBe(true);
  });

  it("[J-01] closes an inactive lobby after the idle limit", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    const changes: boolean[] = [];
    manager.subscribeChanges(({ closed }) => changes.push(closed));
    vi.advanceTimersByTime(LOBBY_IDLE_MINUTES * 60 * 1000);

    expect(manager.cleanupIdleRooms()).toEqual([]); // The room timer already closed it.
    expect(manager.getRoom("ABC234")).toBeNull();
    expect(changes).toEqual([true]);
    expect(manager.hasConsistentMembership()).toBe(true);
  });
});
