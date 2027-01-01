import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  gameEndSchema,
  gameProblemSchema,
  type RoomCreatePayload,
} from "@leap/shared";
import { MathDuelGame, generateProblem } from "../games/mathDuel.js";
import { RoomManager, type RoomIdentity } from "./RoomManager.js";
import type { MatchSaveInput, MatchSaveOutcome } from "../games/saveMatch.js";

const host: RoomIdentity = {
  userId: "10000000-0000-4000-8000-000000000001",
  username: "Host",
  level: 1,
  domain: "mern",
};
const guest: RoomIdentity = {
  ...host,
  userId: "10000000-0000-4000-8000-000000000002",
  username: "Guest",
};
const options = { mode: "math-duel", size: 2, timerSeconds: 60 } as const;
function setup() {
  const save = vi.fn<(input: MatchSaveInput) => Promise<MatchSaveOutcome>>(
    async () => ({
      xpSaved: false,
      players: [],
    }),
  );
  const manager = new RoomManager({
    gameFactory: (_mode, events) => new MathDuelGame(events, 42),
    saveMatch: save,
  });
  const room = manager.create(options, host, "host");
  manager.join(room.code, guest, "guest");
  manager.start(host.userId);
  vi.advanceTimersByTime(3000);
  return { manager, save, code: room.code };
}
function solve(manager: RoomManager, player = host) {
  const problem = gameProblemSchema.parse(
    manager.getGameView(player.userId)?.problem,
  );
  vi.advanceTimersByTime(250);
  manager.gameAnswer(player.userId, {
    matchId: problem.matchId,
    problemId: problem.problemId,
    attemptToken: problem.attemptToken,
    text: String(generateProblem(42, problem.problemNumber - 1).answer),
  });
}

describe("Math Duel room lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(10000);
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("[B-03] enforces the two-player rule on direct manager calls", () => {
    const manager = new RoomManager();
    for (const size of [4, 6]) {
      expect(() =>
        manager.create({ ...options, size } as RoomCreatePayload, host, "host"),
      ).toThrow("Room settings are invalid");
    }
    expect(manager.getRoomCodes()).toEqual([]);
  });

  it("[A-05] restores the same problem and freeze after host reconnection", () => {
    const { manager, code } = setup();
    solve(manager);
    const current = gameProblemSchema.parse(
      manager.getGameView(host.userId)?.problem,
    );
    vi.advanceTimersByTime(250);
    manager.gameAnswer(host.userId, {
      matchId: current.matchId,
      problemId: current.problemId,
      attemptToken: current.attemptToken,
      text: "9999",
    });
    const before = manager.getGameView(host.userId);
    manager.disconnect(host.userId, "host");
    expect(manager.getRoom(code)?.hostId).toBe(guest.userId);
    manager.reconnect(host, "host-new");
    expect(manager.getGameView(host.userId)).toEqual(before);
    expect(manager.getGameView(host.userId)?.countdown).toBeUndefined();
    expect(manager.getRoom(code)?.hostId).toBe(guest.userId);
  });

  it("[E-04] grace expiry forfeits once and gives the opponent a default win", async () => {
    const { manager, save, code } = setup();
    solve(manager);
    manager.disconnect(host.userId, "host");
    await vi.advanceTimersByTimeAsync(30000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toMatchObject({
      mode: "math-duel",
      durationSeconds: 60,
      endReason: "default_win",
    });
    expect(save.mock.calls[0][0].players[0]).toMatchObject({
      userId: guest.userId,
      placement: 1,
      wpm: null,
    });
    expect(save.mock.calls[0][0].players[1]).toMatchObject({
      userId: host.userId,
      forfeited: true,
    });
    expect(manager.getRoom(code)?.status).toBe("results");
    expect(manager.reconnect(host, "late")).toBeNull();
  });

  it("[E-07] finishes a disconnected player normally if still within grace", async () => {
    const { manager, save } = setup();
    await vi.advanceTimersByTimeAsync(50000);
    manager.disconnect(guest.userId, "guest");
    await vi.advanceTimersByTimeAsync(10000);
    expect(save.mock.calls[0][0].endReason).toBe("completed");
    expect(save.mock.calls[0][0].players.every((p) => !p.forfeited)).toBe(true);
    expect(
      gameEndSchema.safeParse(manager.getGameEndForUser(host.userId)).success,
    ).toBe(true);
  });

  it("[D-07] explicit host leave saves once and preserves left results", async () => {
    const { manager, save, code } = setup();
    manager.leave(host.userId);
    manager.leave(host.userId);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(manager.getRoom(code)?.hostId).toBe(guest.userId);
    expect(
      manager
        .getGameEndForUser(guest.userId)
        ?.results.find((p) => p.userId === host.userId)?.left,
    ).toBe(true);
  });

  it("[I-05] retains each player's results until rematch and rejects previous-match input", async () => {
    const { manager, save } = setup();
    const old = gameProblemSchema.parse(
      manager.getGameView(host.userId)?.problem,
    );
    await vi.advanceTimersByTimeAsync(60000);
    expect(save).toHaveBeenCalledTimes(1);
    manager.rematch(host.userId);
    expect(manager.getGameEndForUser(guest.userId)).not.toBeNull();
    manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(3250);
    expect(manager.getGameEndForUser(guest.userId)).toBeNull();
    const next = manager.getGameView(host.userId);
    manager.gameAnswer(host.userId, {
      matchId: old.matchId,
      problemId: old.problemId,
      attemptToken: old.attemptToken,
      text: String(generateProblem(42, 0).answer),
    });
    expect(manager.getGameView(host.userId)).toEqual(next);
  });
});
