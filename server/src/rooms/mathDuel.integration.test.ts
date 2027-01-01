import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  gameEndSchema,
  gameProblemSchema,
  type RoomCreatePayload,
} from "@leap/shared";
import { MathDuelGame, generateProblem } from "../games/mathDuel.js";
import { TypeBattleGame } from "../games/typeBattle.js";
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

  it("keeps capacity fixed after host migration and reconnect", () => {
    for (const size of [2, 4, 6] as const) {
      const manager = new RoomManager();
      const { code, roomId } = manager.create(
        { mode: "type-battle", size, timerSeconds: 30 },
        host,
        "host",
      );
      manager.join(code, guest, "guest");
      manager.disconnect(host.userId, "host");
      const quiz = {
        roomId,
        version: manager.getRoom(code)!.version,
        mode: "cs-quiz",
        timerSeconds: null,
      } as const;
      expect(manager.changeGame(guest.userId, quiz).mode).toBe("cs-quiz");
      const current = manager.reconnect(host, "host-new")!;
      expect(current).toMatchObject({
        hostId: guest.userId,
        mode: "cs-quiz",
        size,
        code,
        roomId,
      });
      const duel = {
        roomId,
        version: current.version,
        mode: "math-duel",
        timerSeconds: 120,
      } as const;
      expect(() => manager.changeGame(host.userId, duel)).toThrow(
        "Only the host",
      );
      if (size === 2)
        expect(manager.changeGame(guest.userId, duel)).toMatchObject({
          size,
          mode: "math-duel",
          timerSeconds: 120,
          players: current.players,
        });
      else
        expect(() => manager.changeGame(guest.userId, duel)).toThrow(
          "room size",
        );
    }
  });

  it.each([false, true])(
    "waits for XP and separates consecutive games (guest rematched %s)",
    async (rematch) => {
      let finish!: () => void;
      const pending = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const save = vi.fn(async (input: MatchSaveInput) => {
        await pending;
        return {
          xpSaved: true,
          players: input.players.map(({ userId }) => ({
            userId,
            xpAwarded: 5,
            totalXp: 5,
            levelBefore: 1,
            levelAfter: 1,
            newBadges: [],
          })),
        };
      });
      const manager = new RoomManager({
        gameFactory: (mode, events) =>
          mode === "math-duel"
            ? new MathDuelGame(events, 42)
            : new TypeBattleGame(events, 1),
        saveMatch: save,
      });
      const { code, roomId } = manager.create(options, host, "host");
      manager.join(code, guest, "guest");
      const first = manager.start(host.userId);
      const change = () =>
        manager.changeGame(host.userId, {
          roomId,
          version: manager.getRoom(code)!.version,
          mode: "type-battle",
          timerSeconds: 30,
        });
      expect(change).toThrow("finish");
      await vi.advanceTimersByTimeAsync(3000);
      expect(change).toThrow("finish");
      await vi.advanceTimersByTimeAsync(60000);
      expect(save).toHaveBeenCalledTimes(1);
      expect(change).toThrow("finish");
      finish();
      await vi.advanceTimersByTimeAsync(0);
      if (rematch) manager.rematch(guest.userId, first.matchId);
      expect(manager.getGameEndForUser(host.userId)).toMatchObject({
        xpSaved: true,
        results: expect.arrayContaining([
          expect.objectContaining({ xpAwarded: 5 }),
        ]),
      });
      const lobby = change();
      expect(lobby).toMatchObject({
        roomId,
        code,
        players: first.players,
        hostId: host.userId,
        size: 2,
        status: "lobby",
        mode: "type-battle",
        timerSeconds: 30,
      });
      for (const player of [host, guest])
        expect(manager.getGameEndForUser(player.userId)).toBeNull();
      const second = manager.start(host.userId);
      expect(second.matchId).not.toBe(first.matchId);
      expect(() => manager.rematch(host.userId, first.matchId)).toThrow(
        "ended",
      );
      await vi.advanceTimersByTimeAsync(33000);
      expect(save).toHaveBeenCalledTimes(2);
      expect(save.mock.calls[0][0]).toMatchObject({
        matchId: first.matchId,
        mode: "math-duel",
        durationSeconds: 60,
      });
      expect(save.mock.calls[1][0]).toMatchObject({
        matchId: second.matchId,
        mode: "type-battle",
        durationSeconds: 30,
      });
    },
  );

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
