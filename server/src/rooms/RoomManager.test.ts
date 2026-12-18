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
  type RoomIdentity,
} from "./RoomManager.js";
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

afterEach(() => {
  vi.useRealTimers();
});

describe("RoomManager", () => {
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
  });

  it("generates a unique room code among open rooms", () => {
    const codes = ["ABC234", "ABC234", "XYZ789"];
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "BAD234",
    });
    manager.create(roomOptions, host, "socket-host");
    const second = manager.create(roomOptions, playerTwo, "socket-two");
    expect(second.code).toBe("XYZ789");
  });

  it("rejects a player when a room is full", () => {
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

  it("rejects a user who tries to join a second room", () => {
    const codes = ["ABC234", "XYZ789"];
    const manager = new RoomManager({
      generateCode: () => codes.shift() ?? "BAD234",
    });
    manager.create(roomOptions, host, "socket-host");
    manager.create(roomOptions, playerTwo, "socket-two");

    expect(() =>
      manager.join("XYZ789", host, "socket-host-second-tab"),
    ).toThrow("You are already in a room.");
  });

  it("passes host to the next player when the host leaves a three-player room", () => {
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

  it("closes an empty room when its last player leaves", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");

    expect(manager.leave(host.userId, "socket-host")).toBeNull();
    expect(manager.getRoom("ABC234")).toBeNull();
  });

  it("requires two players before the host can start", () => {
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");

    expect(() => manager.start(host.userId)).toThrow(
      "At least 2 players are required to start.",
    );
  });

  it("allows only the host to start and transitions through the game states", async () => {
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

  it("allows any player to rematch and makes repeated lobby requests no-ops", async () => {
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

  it("ends the game with no XP fields after all database attempts fail", async () => {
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

  it("keeps a disconnected seat when the player reconnects within the grace period", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.disconnect(playerTwo.userId, "socket-two");
    expect(manager.getRoom("ABC234")?.players[1].connected).toBe(false);

    vi.advanceTimersByTime(RECONNECT_GRACE_SECONDS * 1000 - 1);
    const state = manager.reconnect(playerTwo, "socket-two-new");
    vi.advanceTimersByTime(1);

    expect(state?.players).toHaveLength(2);
    expect(manager.getRoom("ABC234")?.players[1].connected).toBe(true);
  });

  it("removes a player after the reconnect grace period expires", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    manager.join("ABC234", playerTwo, "socket-two");
    manager.disconnect(playerTwo.userId, "socket-two");

    vi.advanceTimersByTime(RECONNECT_GRACE_SECONDS * 1000);

    expect(
      manager.getRoom("ABC234")?.players.map((player) => player.userId),
    ).toEqual([host.userId]);
    expect(manager.getRoomForUser(playerTwo.userId)).toBeNull();
  });

  it("closes an inactive lobby after the idle limit", () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ generateCode: () => "ABC234" });
    manager.create(roomOptions, host, "socket-host");
    vi.advanceTimersByTime(LOBBY_IDLE_MINUTES * 60 * 1000);

    expect(manager.cleanupIdleRooms()).toEqual(["ABC234"]);
    expect(manager.getRoom("ABC234")).toBeNull();
  });
});
