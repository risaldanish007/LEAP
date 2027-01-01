import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  gameProblemSchema,
  gameScoresSchema,
  gameMathResultSchema,
  mathAnswerSchema,
  mathMultiplier,
  roomCreateSchema,
  SOCKET_EVENTS,
  type GameProblem,
  type TimerOptions,
} from "@leap/shared";
import { generateProblem, MathDuelGame } from "./mathDuel.js";
import type { GameEvents, GamePlayer } from "./Game.js";

const players: GamePlayer[] = [1, 2].map((id) => ({
  userId: `10000000-0000-4000-8000-00000000000${id}`,
  username: `Player${id}`,
  level: 1,
  domain: "python-dev",
}));
const seed = 123456;
const start = 10000;
const events = () => ({
  room: vi.fn(),
  player: vi.fn(),
  status: vi.fn(),
  end: vi.fn(),
});
function setup(duration: TimerOptions = 30) {
  const sink = events();
  const game = new MathDuelGame(sink, seed);
  game.start(players, { timerSeconds: duration }, start);
  vi.setSystemTime(start);
  game.tick(start);
  return { game, sink };
}
function view(game: MathDuelGame, player = 0): GameProblem {
  return gameProblemSchema.parse(game.getView(players[player].userId).problem);
}
function payload(game: MathDuelGame, player = 0, text?: string) {
  const current = view(game, player);
  return {
    matchId: current.matchId,
    problemId: current.problemId,
    attemptToken: current.attemptToken,
    text:
      text ?? String(generateProblem(seed, current.problemNumber - 1).answer),
  };
}
function solve(game: MathDuelGame, player = 0) {
  vi.setSystemTime(Math.max(Date.now(), view(game, player).availableAt));
  game.onPlayerEvent(players[player].userId, payload(game, player));
}

// Independent evaluator for the small ASCII grammar; no eval or production helpers.
function evaluate(text: string): number {
  const tokens = text.split(" ");
  const terms = [Number(tokens[0])];
  const signs: string[] = [];
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i];
    const value = Number(tokens[i + 1]);
    if (op === "x") terms[terms.length - 1] *= value;
    else if (op === "/") {
      expect(value).toBeGreaterThan(0);
      expect(terms[terms.length - 1] % value).toBe(0);
      terms[terms.length - 1] /= value;
    } else {
      signs.push(op);
      terms.push(value);
    }
  }
  return terms
    .slice(1)
    .reduce(
      (sum, value, i) => (signs[i] === "+" ? sum + value : sum - value),
      terms[0],
    );
}

describe("Math Duel generation", () => {
  it.each([0, 5, 10, 15, 20])(
    "validates 1000 deterministic problems in band starting at %i",
    (band) => {
      const texts = new Set<string>();
      for (let sample = 0; sample < 1000; sample++) {
        const index = band + (sample % 5);
        const problem = generateProblem(sample * 104729, index);
        expect(problem).toEqual(generateProblem(sample * 104729, index));
        expect(problem.text).toMatch(/^\d+(?: [+/x-] \d+)+$/);
        expect(problem.answer).toBe(evaluate(problem.text));
        expect(Number.isSafeInteger(problem.answer)).toBe(true);
        expect(problem.answer).toBeGreaterThanOrEqual(0);
        const [a, op, b] = problem.text.split(" ");
        if (band === 0 || band === 10) {
          expect(["+", "-"]).toContain(op);
          for (const value of [a, b]) {
            expect(Number(value)).toBeGreaterThanOrEqual(band === 0 ? 0 : 10);
            expect(Number(value)).toBeLessThanOrEqual(band === 0 ? 9 : 99);
          }
        }
        if (band === 5) {
          expect(op).toBe("x");
          for (const value of [a, b]) {
            expect(Number(value)).toBeGreaterThanOrEqual(2);
            expect(Number(value)).toBeLessThanOrEqual(10);
          }
        }
        if (band === 15) {
          expect(["x", "/"]).toContain(op);
          if (op === "x") {
            expect(Number(a)).toBeGreaterThanOrEqual(10);
            expect(Number(a)).toBeLessThanOrEqual(99);
            expect(Number(b)).toBeGreaterThanOrEqual(1);
            expect(Number(b)).toBeLessThanOrEqual(9);
          }
        }
        texts.add(problem.text);
      }
      expect(texts.size).toBeGreaterThan(40);
      if (band === 20)
        expect([...texts].some((text) => text.split(" ").length > 3)).toBe(
          true,
        );
    },
  );
});

describe("Math Duel game", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
  });
  afterEach(() => vi.useRealTimers());

  it("sends the same sequence independently, with no prompt during countdown", () => {
    const sink = events();
    const game = new MathDuelGame(sink, seed);
    game.start(players, { timerSeconds: 30 }, start + 3000);
    expect(game.getView(players[0].userId).problem).toBeUndefined();
    vi.setSystemTime(start + 3000);
    game.tick(Date.now());
    expect(view(game).text).toBe(view(game, 1).text);
    solve(game);
    expect(view(game).problemNumber).toBe(2);
    expect(view(game, 1).problemNumber).toBe(1);
    solve(game, 1);
    expect(view(game).text).toBe(view(game, 1).text);
  });

  it("uses the streak before the answer at every multiplier threshold", () => {
    const { game } = setup();
    let total = 0;
    [10, 10, 10, 15, 15, 15, 20, 20].forEach((points, index) => {
      expect(mathMultiplier(index) * 10).toBe(points);
      solve(game);
      total += points;
      expect(game.getResults()[0].score).toBe(total);
    });
    expect(game.getResults()[0].mathStats?.bestStreak).toBe(8);
  });

  it("freezes for one second without changing the problem or subtracting points", () => {
    const { game } = setup();
    solve(game);
    const current = view(game);
    vi.setSystemTime(current.availableAt);
    const wrong = payload(game, 0, "999999999999");
    game.onPlayerEvent(players[0].userId, wrong);
    const frozen = view(game);
    expect(frozen).toMatchObject({
      text: current.text,
      problemId: current.problemId,
      streak: 0,
      multiplier: 1,
      lockedUntil: Date.now() + 1000,
    });
    const retry = payload(game);
    vi.setSystemTime(frozen.lockedUntil - 1);
    game.onPlayerEvent(players[0].userId, retry);
    expect(game.getResults()[0].score).toBe(10);
    vi.setSystemTime(frozen.lockedUntil);
    game.onPlayerEvent(players[0].userId, wrong);
    expect(view(game).lockedUntil).toBe(frozen.lockedUntil);
    game.onPlayerEvent(players[0].userId, retry);
    expect(game.getResults()[0]).toMatchObject({
      score: 20,
      mathStats: {
        problemsSolved: 2,
        incorrectAnswers: 1,
        accuracy: 66.7,
        bestStreak: 1,
      },
    });
  });

  it("ignores early, duplicate, stale and previous-match packets", () => {
    const { game } = setup();
    const first = payload(game);
    vi.setSystemTime(start + 249);
    game.onPlayerEvent(players[0].userId, first);
    expect(game.getResults()[0].score).toBe(0);
    vi.setSystemTime(start + 250);
    game.onPlayerEvent(players[0].userId, first);
    vi.setSystemTime(start + 500);
    game.onPlayerEvent(players[0].userId, first);
    game.onPlayerEvent(players[0].userId, {
      ...payload(game),
      matchId: players[1].userId,
    });
    expect(game.getResults()[0].score).toBe(10);
    solve(game);
    expect(game.getResults()[0].score).toBe(20);
  });

  it("trims digits, accepts leading zeros, and ignores invalid answers", () => {
    const { game } = setup();
    vi.setSystemTime(start + 250);
    for (const invalid of [
      "",
      " ",
      "-1",
      "1.0",
      "1e2",
      "+1",
      "1 2",
      "١",
      "1234567890123",
    ]) {
      expect(
        mathAnswerSchema.safeParse(payload(game, 0, invalid)).success,
      ).toBe(false);
      game.onPlayerEvent(players[0].userId, payload(game, 0, invalid));
    }
    expect(game.getResults()[0].mathStats?.incorrectAnswers).toBe(0);
    game.onPlayerEvent(
      players[0].userId,
      payload(game, 0, `  00${generateProblem(seed, 0).answer}  `),
    );
    expect(game.getResults()[0].score).toBe(10);
  });

  it.each([30, 60, 120] as const)(
    "ends exactly once at %i seconds and rejects late input",
    (duration) => {
      const { game, sink } = setup(duration);
      const first = payload(game);
      vi.setSystemTime(start + duration * 1000);
      game.onPlayerEvent(players[0].userId, first);
      game.tick(Date.now());
      game.forfeit(players[1].userId);
      expect(sink.end).toHaveBeenCalledTimes(1);
      expect(sink.end.mock.calls[0][1]).toBe("completed");
      expect(
        game.getResults().every((p) => p.score === 0 && p.wpm === null),
      ).toBe(true);
    },
  );

  it("ranks highest score first, then first to reach the tied score, even within a millisecond", () => {
    const { game } = setup();
    solve(game, 1);
    solve(game, 0);
    expect(game.getResults()[0].userId).toBe(players[1].userId);
    solve(game, 0);
    expect(game.getResults()[0].userId).toBe(players[0].userId);
  });

  it("restores problem, scores, streak and freeze without restarting countdown or timing", () => {
    const { game } = setup();
    solve(game);
    const current = view(game);
    vi.setSystemTime(current.availableAt);
    game.onPlayerEvent(players[0].userId, payload(game, 0, "9999"));
    const before = view(game);
    vi.setSystemTime(Date.now() + 300);
    const resumed = game.getView(players[0].userId);
    expect(resumed.countdown).toBeUndefined();
    expect(view(game)).toEqual({ ...before, serverNow: Date.now() });
    expect(gameScoresSchema.parse(resumed.scores).players[0].points).toBe(10);
  });

  it("forfeits once, ranks the leaver last and sends no further private prompts", () => {
    const { game, sink } = setup();
    solve(game);
    const answer = payload(game);
    game.forfeit(players[0].userId);
    game.forfeit(players[0].userId);
    game.onPlayerEvent(players[0].userId, answer);
    expect(sink.end).toHaveBeenCalledTimes(1);
    expect(sink.end.mock.calls[0][1]).toBe("default_win");
    expect(game.getResults()[0].userId).toBe(players[1].userId);
    expect(game.getView(players[0].userId)).toEqual({});
  });

  it("serializes only allowlisted public data, never seeds or answers", () => {
    const sink = events();
    const game = new MathDuelGame(sink as GameEvents, seed);
    game.start(players, { timerSeconds: 30 }, start);
    game.tick(start);
    solve(game);
    for (const [, event, data] of sink.player.mock.calls) {
      if (event === SOCKET_EVENTS.gameProblem)
        expect(gameProblemSchema.safeParse(data).success).toBe(true);
      else expect(gameMathResultSchema.safeParse(data).success).toBe(true);
    }
    const serialized = JSON.stringify([
      game.getView(players[0].userId),
      sink.player.mock.calls,
      sink.room.mock.calls,
      game.getResults(),
    ]);
    expect(serialized).not.toMatch(/"(?:seed|answer|answers)":/);
    expect(game.getView("unknown")).toEqual({});
  });

  it("enforces exactly two players and valid durations in shared validation and the game", () => {
    for (const size of [1, 4, 6])
      expect(
        roomCreateSchema.safeParse({
          mode: "math-duel",
          size,
          timerSeconds: 30,
        }).success,
      ).toBe(false);
    for (const timerSeconds of [null, 0, 90])
      expect(
        roomCreateSchema.safeParse({ mode: "math-duel", size: 2, timerSeconds })
          .success,
      ).toBe(false);
    const game = new MathDuelGame(events());
    expect(() =>
      game.start(players.slice(0, 1), { timerSeconds: 30 }, start),
    ).toThrow();
    expect(() => game.start(players, { timerSeconds: null }, start)).toThrow();
  });
});
