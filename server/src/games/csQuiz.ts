import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GAME_COUNTDOWN_SECONDS,
  QUIZ_MAX_ANSWER_LENGTH,
  QUIZ_BETWEEN_ROUNDS_MS,
  QUIZ_MAX_QUESTIONS,
  QUIZ_POINTS,
  QUIZ_ROUND_SECONDS,
  QUIZ_TARGET_SCORE,
  QUIZ_WRONG_LOCKOUT_SECONDS,
  type MatchEndReason,
} from "@leap/shared";
import { z } from "zod";
import type { Game, GameEvents, GamePlayer, GameResult } from "./Game.js";

const questionSchema = z
  .object({
    id: z
      .string()
      .regex(/^q-\d{4,}$/)
      .refine((id) => Number(id.slice(2)) >= 1),
    text: z.string().trim().min(1).endsWith("?"),
    difficulty: z.enum(["easy", "medium", "hard"]),
    answers: z.array(z.string().regex(/^[a-z0-9]+(?: [a-z0-9]+)*$/)).min(1),
    active: z.boolean(),
  })
  .strict();

export type QuizDifficulty = "easy" | "medium" | "hard";
export interface QuizQuestion {
  id: string;
  text: string;
  difficulty: QuizDifficulty;
  answers: string[];
  active: boolean;
}

export function validateQuizQuestions(value: unknown): QuizQuestion[] {
  const parsed = z.array(questionSchema).parse(value);
  const ids = new Set<string>();
  const texts = new Set<string>();
  for (const question of parsed) {
    if (ids.has(question.id))
      throw new Error(`Duplicate question id ${question.id}.`);
    const normalizedText = question.text.trim();
    if (texts.has(normalizedText))
      throw new Error(`Duplicate question text ${normalizedText}.`);
    ids.add(question.id);
    texts.add(normalizedText);
    if (new Set(question.answers).size !== question.answers.length)
      throw new Error(`Question ${question.id} has duplicate answers.`);
  }
  for (const difficulty of ["easy", "medium", "hard"] as const) {
    const count = parsed.filter(
      (question) => question.active && question.difficulty === difficulty,
    ).length;
    if (count < 10)
      throw new Error(
        `At least 10 active ${difficulty} questions are required.`,
      );
  }
  return parsed;
}

export function loadQuizQuestions(): QuizQuestion[] {
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  const questionPath = resolve(
    moduleDirectory,
    "../../content/quiz/questions.json",
  );
  return validateQuizQuestions(
    JSON.parse(readFileSync(questionPath, "utf8")) as unknown,
  );
}

export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/ +/g, " ");
}

export function answerMatches(
  text: string,
  answers: readonly string[],
): boolean {
  const normalized = normalizeAnswer(text);
  return answers.includes(normalized);
}

export function quizDifficultyForQuestion(number: number): QuizDifficulty {
  if (number <= 8) return "easy";
  if (number <= 17) return "medium";
  return "hard";
}

interface ScoreEntry {
  points: number;
  correctAnswers: number;
  reachedAt: number;
  forfeited: boolean;
}

export class CsQuizGame implements Game {
  readonly matchId = randomUUID();
  private readonly events: GameEvents;
  private readonly seed: number;
  private readonly players = new Map<string, GamePlayer>();
  private readonly scores = new Map<string, ScoreEntry>();
  private readonly questions: QuizQuestion[];
  private readonly usedQuestionIds = new Set<string>();
  private readonly lockouts = new Map<string, number>();
  private startsAt = 0;
  private roundEndsAt = 0;
  private nextAt = 0;
  private questionNumber = 0;
  private currentQuestion: QuizQuestion | null = null;
  private roundLocked = false;
  private started = false;
  private finished = false;
  private latestRound: Record<string, unknown> | undefined;
  private randomState: number;
  private suddenDeathRound = 0;
  private suddenDeathWinnerId: string | null = null;

  constructor(
    events: GameEvents,
    questions: QuizQuestion[],
    seed = randomBytes(4).readUInt32LE(),
  ) {
    this.events = events;
    this.questions = questions.filter((question) => question.active);
    this.seed = seed >>> 0;
    this.randomState = this.seed || 1;
  }

  start(
    players: GamePlayer[],
    _options: { timerSeconds: 30 | 60 | 120 | null },
    startsAt: number,
  ): void {
    this.startsAt = startsAt;
    for (const player of players) {
      this.players.set(player.userId, player);
      this.scores.set(player.userId, {
        points: 0,
        correctAnswers: 0,
        reachedAt: startsAt,
        forfeited: false,
      });
    }
    this.broadcastScores();
    this.events.room("game:countdown", {
      startsAt,
      serverNow: startsAt - GAME_COUNTDOWN_SECONDS * 1000,
      durationSeconds: null,
    });
  }

  onPlayerEvent(playerId: string, event: unknown): void {
    if (
      !this.started ||
      this.finished ||
      this.roundLocked ||
      !this.currentQuestion
    )
      return;
    const score = this.scores.get(playerId);
    if (!score || score.forfeited) return;
    const now = Date.now();
    if (now >= this.roundEndsAt) {
      this.resolveRound(null, now);
      return;
    }
    const payload = event as { text?: unknown };
    if (
      typeof payload.text !== "string" ||
      payload.text.length > QUIZ_MAX_ANSWER_LENGTH
    )
      return;
    if ((this.lockouts.get(playerId) ?? 0) > now) return;
    if (!answerMatches(payload.text, this.currentQuestion.answers)) {
      const lockedUntil = now + QUIZ_WRONG_LOCKOUT_SECONDS * 1000;
      this.lockouts.set(playerId, lockedUntil);
      this.events.player(playerId, "game:answerResult", {
        correct: false,
        lockedUntil,
      });
      return;
    }
    this.resolveRound(playerId, now);
  }

  tick(nowMs: number): void {
    if (this.finished) return;
    if (!this.started && nowMs >= this.startsAt) {
      this.started = true;
      this.events.status("playing");
      this.beginQuestion(nowMs);
    }
    if (!this.started || this.roundLocked) {
      if (this.roundLocked && this.nextAt > 0 && nowMs >= this.nextAt)
        this.advanceAfterRound(nowMs);
      return;
    }
    if (nowMs >= this.roundEndsAt) this.resolveRound(null, nowMs);
  }

  getView(playerId: string): {
    countdown?: unknown;
    question?: unknown;
    scores?: unknown;
    round?: unknown;
    answerResult?: unknown;
  } {
    return {
      countdown: {
        startsAt: this.startsAt,
        serverNow: Date.now(),
        durationSeconds: null,
      },
      ...(this.currentQuestion && !this.roundLocked
        ? { question: this.questionPayload(Date.now()) }
        : {}),
      scores: this.scorePayload(),
      ...(this.latestRound ? { round: this.latestRound } : {}),
      ...((this.lockouts.get(playerId) ?? 0) > Date.now()
        ? {
            answerResult: {
              correct: false,
              lockedUntil: this.lockouts.get(playerId),
            },
          }
        : {}),
    };
  }

  isFinished(): boolean {
    return this.finished;
  }

  dispose(): void {
    this.finished = true;
    this.lockouts.clear();
  }

  getResults(): GameResult[] {
    return this.buildResults();
  }

  forfeit(playerId: string): void {
    const entry = this.scores.get(playerId);
    if (!entry || entry.forfeited || this.finished) return;
    entry.forfeited = true;
    const remaining = [...this.scores.values()].filter(
      (score) => !score.forfeited,
    );
    if (remaining.length <= 1)
      this.finish(remaining.length === 1 ? "default_win" : "forfeit");
    else this.broadcastScores();
  }

  private beginQuestion(now: number): void {
    if (this.finished) return;
    const topScore = Math.max(
      ...[...this.scores.values()]
        .filter((score) => !score.forfeited)
        .map((score) => score.points),
    );
    if (topScore >= QUIZ_TARGET_SCORE) {
      this.finish("completed");
      return;
    }
    if (this.questionNumber >= QUIZ_MAX_QUESTIONS) {
      if (this.suddenDeathRound > 0) {
        if (this.suddenDeathRound >= 3) {
          this.finish("completed");
          return;
        }
        this.suddenDeathRound += 1;
        this.beginSelectedQuestion("hard", now, true);
        return;
      }
      if (this.topPlayers().length > 1) {
        this.suddenDeathRound = 1;
        this.beginSelectedQuestion("hard", now, true);
        return;
      }
      this.finish("completed");
      return;
    }
    const difficulty = quizDifficultyForQuestion(this.questionNumber + 1);
    this.beginSelectedQuestion(difficulty, now, false);
  }

  private beginSelectedQuestion(
    difficulty: QuizDifficulty,
    now: number,
    suddenDeath: boolean,
  ): void {
    const candidates = this.questions.filter(
      (question) =>
        question.difficulty === difficulty &&
        !this.usedQuestionIds.has(question.id),
    );
    if (candidates.length === 0) {
      if (suddenDeath) {
        this.finish("completed");
        return;
      }
      throw new Error(`No unused ${difficulty} quiz questions remain.`);
    }
    const question =
      candidates[Math.floor(this.nextRandom() * candidates.length)];
    this.currentQuestion = question;
    this.usedQuestionIds.add(question.id);
    if (!suddenDeath) this.questionNumber += 1;
    this.roundLocked = false;
    this.nextAt = 0;
    this.lockouts.clear();
    this.roundEndsAt = now + QUIZ_ROUND_SECONDS * 1000;
    this.events.room("game:question", this.questionPayload(now));
  }

  private questionPayload(serverNow: number) {
    return {
      questionNumber: this.isSuddenDeath()
        ? QUIZ_MAX_QUESTIONS + this.suddenDeathRound
        : this.questionNumber,
      text: this.currentQuestion?.text ?? "",
      difficulty: this.currentQuestion?.difficulty ?? "hard",
      points: QUIZ_POINTS[this.currentQuestion?.difficulty ?? "hard"],
      endsAt: this.roundEndsAt,
      serverNow,
    };
  }

  private resolveRound(winnerId: string | null, now: number): void {
    if (this.roundLocked || !this.currentQuestion) return;
    this.roundLocked = true;
    const suddenDeath = this.isSuddenDeath();
    const pointsAwarded =
      winnerId && !suddenDeath
        ? QUIZ_POINTS[this.currentQuestion.difficulty]
        : 0;
    if (winnerId) {
      const winner = this.scores.get(winnerId);
      if (winner) {
        winner.correctAnswers += 1;
        winner.points += pointsAwarded;
        winner.reachedAt = now;
      }
    }
    if (winnerId && suddenDeath) this.suddenDeathWinnerId = winnerId;
    this.nextAt = now + QUIZ_BETWEEN_ROUNDS_MS;
    this.latestRound = {
      winnerId,
      answer: this.currentQuestion.answers[0],
      pointsAwarded,
      scores: this.scorePayload().players,
      nextAt: this.nextAt,
    };
    this.events.room("game:round", this.latestRound);
    this.broadcastScores();
    if (this.suddenDeathWinnerId) this.finish("completed");
    else if (
      Math.max(
        ...[...this.scores.values()]
          .filter((score) => !score.forfeited)
          .map((score) => score.points),
      ) >= QUIZ_TARGET_SCORE
    )
      this.finish("completed");
  }

  private advanceAfterRound(now: number): void {
    this.latestRound = undefined;
    this.currentQuestion = null;
    this.beginQuestion(now);
  }

  private isSuddenDeath(): boolean {
    return (
      this.questionNumber >= QUIZ_MAX_QUESTIONS && this.suddenDeathRound > 0
    );
  }
  private topPlayers(): string[] {
    const active = [...this.scores.entries()].filter(
      ([, score]) => !score.forfeited,
    );
    const highest = Math.max(...active.map(([, score]) => score.points));
    return active
      .filter(([, score]) => score.points === highest)
      .map(([userId]) => userId);
  }
  private scorePayload() {
    return {
      players: [...this.scores.entries()].map(([userId, score]) => ({
        userId,
        points: score.points,
        correctAnswers: score.correctAnswers,
      })),
    };
  }
  private broadcastScores(): void {
    this.events.room("game:scores", this.scorePayload());
  }
  private nextRandom(): number {
    this.randomState = (this.randomState + 0x6d2b79f5) | 0;
    let value = Math.imul(
      this.randomState ^ (this.randomState >>> 15),
      1 | this.randomState,
    );
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
  private finish(reason: MatchEndReason): void {
    if (this.finished) return;
    this.finished = true;
    this.events.end(this.buildResults(), reason);
  }
  private buildResults(): GameResult[] {
    const rows = [...this.scores.entries()].sort((a, b) => {
      if (a[1].forfeited !== b[1].forfeited)
        return Number(a[1].forfeited) - Number(b[1].forfeited);
      if (this.suddenDeathWinnerId && a[0] !== b[0])
        return a[0] === this.suddenDeathWinnerId
          ? -1
          : b[0] === this.suddenDeathWinnerId
            ? 1
            : 0;
      return b[1].points - a[1].points || a[1].reachedAt - b[1].reachedAt;
    });
    return rows.map(([userId, score], index) => ({
      userId,
      username: this.players.get(userId)?.username ?? "Player",
      score: score.points,
      wpm: null,
      placement: index + 1,
      forfeited: score.forfeited,
      correctAnswers: score.correctAnswers,
    }));
  }
}
