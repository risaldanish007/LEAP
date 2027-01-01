import { randomBytes, randomUUID } from "node:crypto";
import {
  GAME_COUNTDOWN_SECONDS,
  MATH_BASE_POINTS,
  MATH_FREEZE_MS,
  MATH_MIN_ANSWER_MS,
  SOCKET_EVENTS,
  TIMER_OPTIONS,
  mathAnswerSchema,
  mathMultiplier,
  type GameProblem,
  type GameScores,
  type GameMathResult,
  type MatchEndReason,
  type TimerOptions,
} from "@leap/shared";
import type { Game, GameEvents, GamePlayer, GameResult } from "./Game.js";

interface Problem {
  text: string;
  answer: number;
}

/** Zero-based index. Each problem has its own deterministic random stream. */
export function generateProblem(seed: number, index: number): Problem {
  if (!Number.isSafeInteger(index) || index < 0)
    throw new Error("Problem index must be a non-negative integer.");
  let state = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  const integer = (min: number, max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return min + Math.floor((state / 4294967296) * (max - min + 1));
  };
  const addOrSubtract = (min: number, max: number): Problem => {
    const a = integer(min, max);
    const b = integer(min, max);
    return integer(0, 1)
      ? { text: `${a} + ${b}`, answer: a + b }
      : {
          text: `${Math.max(a, b)} - ${Math.min(a, b)}`,
          answer: Math.abs(a - b),
        };
  };
  if (index < 5) return addOrSubtract(0, 9);
  if (index < 10) {
    const a = integer(2, 10);
    const b = integer(2, 10);
    return { text: `${a} x ${b}`, answer: a * b };
  }
  if (index < 15) return addOrSubtract(10, 99);
  if (index < 20) {
    const a = integer(10, 99);
    const b = integer(2, 9);
    if (integer(0, 1)) return { text: `${a} x ${b}`, answer: a * b };
    const quotient = integer(2, Math.floor(99 / b));
    return { text: `${quotient * b} / ${b}`, answer: quotient };
  }
  const a = integer(10, 99);
  const b = integer(2, 9);
  const c = integer(2, 9);
  switch (integer(0, 4)) {
    case 0:
      return { text: `${a} + ${b} x ${c}`, answer: a + b * c };
    case 1:
      return { text: `${a + b * c} - ${b} x ${c}`, answer: a };
    case 2:
      return { text: `${a * b} / ${b} + ${c}`, answer: a + c };
    case 3:
      return { text: `${a} x ${b} - ${c}`, answer: a * b - c };
    default:
      return addOrSubtract(10, 999);
  }
}

interface PlayerState {
  player: GamePlayer;
  score: number;
  solved: number;
  incorrect: number;
  streak: number;
  bestStreak: number;
  reachedAt: number;
  reachedOrder: number;
  forfeited: boolean;
  problem: Problem;
  problemId: string;
  attemptToken: string;
  deliveredAt: number;
  lockedUntil: number;
}

export class MathDuelGame implements Game {
  readonly matchId = randomUUID();
  private readonly players = new Map<string, PlayerState>();
  private startsAt = 0;
  private endsAt = 0;
  private timerSeconds: TimerOptions = 60;
  private started = false;
  private finished = false;
  private scoreOrder = 0;

  constructor(
    private readonly events: GameEvents,
    private readonly seed = randomBytes(4).readUInt32LE(),
  ) {}

  start(
    players: GamePlayer[],
    options: { timerSeconds: TimerOptions | null },
    startsAt: number,
  ): void {
    if (
      players.length !== 2 ||
      new Set(players.map((p) => p.userId)).size !== 2 ||
      options.timerSeconds === null ||
      !TIMER_OPTIONS.includes(options.timerSeconds)
    )
      throw new Error("Math Duel requires two players and a valid duration.");
    this.timerSeconds = options.timerSeconds;
    this.startsAt = startsAt;
    this.endsAt = startsAt + this.timerSeconds * 1000;
    for (const player of players) {
      this.players.set(player.userId, {
        player,
        score: 0,
        solved: 0,
        incorrect: 0,
        streak: 0,
        bestStreak: 0,
        reachedAt: startsAt,
        reachedOrder: 0,
        forfeited: false,
        problem: generateProblem(this.seed, 0),
        problemId: randomUUID(),
        attemptToken: randomUUID(),
        deliveredAt: startsAt,
        lockedUntil: 0,
      });
    }
    this.events.room(SOCKET_EVENTS.gameCountdown, {
      startsAt,
      serverNow: startsAt - GAME_COUNTDOWN_SECONDS * 1000,
      durationSeconds: this.timerSeconds,
    });
    this.broadcastScores();
  }

  tick(nowMs: number): void {
    if (this.finished) return;
    if (!this.started && nowMs >= this.startsAt) {
      this.started = true;
      this.events.status("playing");
      if (nowMs < this.endsAt) {
        for (const state of this.players.values()) {
          state.deliveredAt = nowMs;
          this.sendProblem(state, nowMs);
        }
      }
    }
    if (this.started && nowMs >= this.endsAt) this.finish("completed");
  }

  onPlayerEvent(playerId: string, event: unknown): void {
    const state = this.players.get(playerId);
    if (!this.started || this.finished || !state || state.forfeited) return;
    const now = Date.now();
    if (now >= this.endsAt) {
      this.finish("completed");
      return;
    }
    if (
      now < this.startsAt ||
      now < state.lockedUntil ||
      now < state.deliveredAt + MATH_MIN_ANSWER_MS
    )
      return;
    const parsed = mathAnswerSchema.safeParse(event);
    if (!parsed.success) return;
    const payload = parsed.data;
    if (
      payload.matchId !== this.matchId ||
      payload.problemId !== state.problemId ||
      payload.attemptToken !== state.attemptToken
    )
      return;

    const correct = Number(payload.text) === state.problem.answer;
    const pointsAwarded = correct
      ? MATH_BASE_POINTS * mathMultiplier(state.streak)
      : 0;
    this.events.player(playerId, SOCKET_EVENTS.gameMathResult, {
      matchId: this.matchId,
      problemId: state.problemId,
      correct,
      pointsAwarded,
    } satisfies GameMathResult);
    // Rotate after every accepted attempt, including wrong answers, so replayed
    // packets cannot extend a freeze or answer a subsequent problem.
    state.attemptToken = randomUUID();
    if (correct) {
      state.score += pointsAwarded;
      state.solved += 1;
      state.streak += 1;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      state.reachedAt = now;
      state.reachedOrder = ++this.scoreOrder;
      state.problem = generateProblem(this.seed, state.solved);
      state.problemId = randomUUID();
      state.deliveredAt = now;
      state.lockedUntil = 0;
    } else {
      state.incorrect += 1;
      state.streak = 0;
      state.lockedUntil = now + MATH_FREEZE_MS;
    }
    this.sendProblem(state, now);
    this.broadcastScores();
  }

  getView(playerId: string): ReturnType<Game["getView"]> {
    const state = this.players.get(playerId);
    if (!state || state.forfeited) return {};
    const now = Date.now();
    return {
      // An ongoing match resumes from its deadline, without a countdown event.
      ...(!this.started && !this.finished
        ? {
            countdown: {
              startsAt: this.startsAt,
              serverNow: now,
              durationSeconds: this.timerSeconds,
            },
          }
        : {}),
      ...(this.started && !this.finished && now < this.endsAt
        ? { problem: this.problemPayload(state, now) }
        : {}),
      scores: this.scorePayload(),
    };
  }

  isFinished(): boolean {
    return this.finished;
  }
  dispose(): void {
    this.finished = true;
  }

  forfeit(playerId: string): void {
    const state = this.players.get(playerId);
    if (!state || state.forfeited || this.finished) return;
    if (this.started && Date.now() >= this.endsAt) {
      this.finish("completed");
      return;
    }
    state.forfeited = true;
    this.finish(
      [...this.players.values()].some((p) => !p.forfeited)
        ? "default_win"
        : "forfeit",
    );
  }

  getResults(): GameResult[] {
    return [...this.players.values()]
      .sort(
        (a, b) =>
          Number(a.forfeited) - Number(b.forfeited) ||
          b.score - a.score ||
          a.reachedAt - b.reachedAt ||
          a.reachedOrder - b.reachedOrder,
      )
      .map((state, index) => ({
        userId: state.player.userId,
        username: state.player.username,
        score: state.score,
        wpm: null,
        placement: index + 1,
        forfeited: state.forfeited,
        mathStats: {
          problemsSolved: state.solved,
          incorrectAnswers: state.incorrect,
          accuracy:
            state.solved + state.incorrect === 0
              ? 0
              : Math.round(
                  (state.solved / (state.solved + state.incorrect)) * 1000,
                ) / 10,
          bestStreak: state.bestStreak,
        },
      }));
  }

  private problemPayload(state: PlayerState, now: number): GameProblem {
    // Explicit allowlist: never serialize the internal problem or player state.
    return {
      matchId: this.matchId,
      problemId: state.problemId,
      attemptToken: state.attemptToken,
      problemNumber: state.solved + 1,
      text: state.problem.text,
      streak: state.streak,
      multiplier: mathMultiplier(state.streak),
      lockedUntil: state.lockedUntil,
      availableAt: state.deliveredAt + MATH_MIN_ANSWER_MS,
      endsAt: this.endsAt,
      serverNow: now,
    };
  }

  private sendProblem(state: PlayerState, now: number): void {
    if (!state.forfeited)
      this.events.player(
        state.player.userId,
        SOCKET_EVENTS.gameProblem,
        this.problemPayload(state, now),
      );
  }
  private scorePayload(): GameScores {
    return {
      players: [...this.players.values()].map((state) => ({
        userId: state.player.userId,
        points: state.score,
        correctAnswers: state.solved,
      })),
    };
  }
  private broadcastScores(): void {
    this.events.room(SOCKET_EVENTS.gameScores, this.scorePayload());
  }
  private finish(reason: MatchEndReason): void {
    if (this.finished) return;
    this.finished = true;
    this.events.end(this.getResults(), reason);
  }
}
