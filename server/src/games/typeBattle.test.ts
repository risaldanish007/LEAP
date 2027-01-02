import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameEvents, GamePlayer, GameResult } from "./Game.js";
import { TypeBattleGame } from "./typeBattle.js";

const players: GamePlayer[] = [
  {
    userId: "10000000-0000-4000-8000-000000000001",
    username: "One",
    level: 1,
    domain: "python-dev",
  },
  {
    userId: "10000000-0000-4000-8000-000000000002",
    username: "Two",
    level: 1,
    domain: "mern",
  },
];

function setup(timerSeconds: 30 | 60 | 120 = 30, seed = 123) {
  const roomEvents: Array<{ event: string; payload: unknown }> = [];
  const playerEvents: Array<{
    userId: string;
    payload: { startIndex: number; text: string };
  }> = [];
  const statuses: string[] = [];
  const ended: Array<{ results: GameResult[]; reason: string }> = [];
  const events: GameEvents = {
    room: (event, payload) => roomEvents.push({ event, payload }),
    player: (userId, _event, payload) =>
      playerEvents.push({
        userId,
        payload: payload as { startIndex: number; text: string },
      }),
    status: (status) => statuses.push(status),
    end: (results, reason) => ended.push({ results, reason }),
  };
  const game = new TypeBattleGame(events, seed);
  const startAt = Date.now() + 3000;
  game.start(players, { timerSeconds }, startAt);
  vi.setSystemTime(startAt);
  game.tick(startAt);
  return { game, roomEvents, playerEvents, statuses, ended, startAt };
}

function sendProgress(
  game: TypeBattleGame,
  player: GamePlayer,
  correctChars: number,
) {
  game.onPlayerEvent(player.userId, { matchId: game.matchId, correctChars });
}

afterEach(() => vi.useRealTimers());

describe("TypeBattleGame", () => {
  it("rejects untagged and previous-match input at the game boundary", () => {
    vi.useFakeTimers();
    const previous = setup().game;
    const { game } = setup();
    vi.advanceTimersByTime(5000);
    game.onPlayerEvent(players[0].userId, { correctChars: 60 });
    game.onPlayerEvent(players[0].userId, {
      matchId: previous.matchId,
      correctChars: 70,
    });
    expect(game.getResults()[0]).toMatchObject({ score: 0, wpm: 0 });
  });

  it("generates the same stream for a seed and different streams for different seeds", () => {
    vi.useFakeTimers();
    const first = setup(30, 123).playerEvents[0].payload.text;
    const repeated = setup(30, 123).playerEvents[0].payload.text;
    const different = setup(30, 124).playerEvents[0].payload.text;
    expect(first).toBe(repeated);
    expect(different).not.toBe(first);
  });

  it("sends the opening chunk to each player and extends it near the end", () => {
    vi.useFakeTimers();
    const { game, playerEvents } = setup();
    expect(playerEvents).toHaveLength(2);
    expect(playerEvents[0].payload.startIndex).toBe(0);
    expect(playerEvents[0].payload.text.trim().split(" ")).toHaveLength(40);
    const firstChunkLength = playerEvents[0].payload.text.length;
    vi.advanceTimersByTime(10_000);
    sendProgress(game, players[0], firstChunkLength - 50);
    expect(playerEvents).toHaveLength(3);
    expect(playerEvents[2].payload.startIndex).toBe(firstChunkLength);
  });

  it("keeps the last accepted value for decreases, unsent claims, and excessive speed", () => {
    vi.useFakeTimers();
    const { game, startAt, playerEvents } = setup();
    const sentLength = playerEvents[0].payload.text.length;
    vi.setSystemTime(startAt + 1000);
    sendProgress(game, players[0], 25);
    sendProgress(game, players[0], 10);
    sendProgress(game, players[0], 31);
    expect(game.getResults()[0].score).toBe(25);

    vi.setSystemTime(startAt + 20_000);
    sendProgress(game, players[0], sentLength + 1);
    expect(game.getResults()[0].score).toBe(25);
  });

  it("ranks higher correct-character counts first", () => {
    vi.useFakeTimers();
    const { game, startAt } = setup(60);
    vi.setSystemTime(startAt + 5000);
    sendProgress(game, players[0], 50);
    vi.setSystemTime(startAt + 6000);
    sendProgress(game, players[1], 40);
    expect(game.getResults().map((row) => row.userId)).toEqual([
      players[0].userId,
      players[1].userId,
    ]);
    expect(game.getResults()[0].wpm).toBe(10);
  });

  it("breaks equal-count ties in favor of whoever reached the count first", () => {
    vi.useFakeTimers();
    const { game, startAt } = setup(60);
    vi.setSystemTime(startAt + 5000);
    sendProgress(game, players[0], 50);
    vi.setSystemTime(startAt + 6000);
    sendProgress(game, players[1], 50);
    expect(game.getResults().map((row) => row.userId)).toEqual([
      players[0].userId,
      players[1].userId,
    ]);
  });

  it("ranks a forfeited player last even if they had more correct characters", () => {
    vi.useFakeTimers();
    const { game, startAt } = setup(60);
    vi.setSystemTime(startAt + 5000);
    sendProgress(game, players[0], 40);
    sendProgress(game, players[1], 50);
    game.forfeit(players[1].userId);
    expect(game.getResults().map((row) => row.userId)).toEqual([
      players[0].userId,
      players[1].userId,
    ]);
    expect(game.getResults()[1].forfeited).toBe(true);
  });

  it("awards the remaining player the default win after a forfeit", () => {
    vi.useFakeTimers();
    const { game, ended } = setup();
    game.forfeit(players[1].userId);
    expect(game.isFinished()).toBe(true);
    expect(game.getResults().map((row) => row.placement)).toEqual([1, 2]);
    expect(game.getResults()[0].forfeited).toBe(false);
    expect(game.getResults()[1].forfeited).toBe(true);
    expect(ended).toHaveLength(1);
    expect(ended[0].reason).toBe("default_win");
  });

  it("ends when the selected duration expires", () => {
    vi.useFakeTimers();
    const timed = setup(30);
    const gameLoop = setInterval(() => timed.game.tick(Date.now()), 100);
    vi.advanceTimersByTime(30_000);
    clearInterval(gameLoop);
    expect(timed.game.isFinished()).toBe(true);
    expect(timed.ended[0].reason).toBe("completed");
  });
});
