import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameEvents, GamePlayer, GameResult } from "./Game.js";
import {
  answerMatches,
  CsQuizGame,
  loadQuizQuestions,
  normalizeAnswer,
  quizDifficultyForQuestion,
  validateQuizQuestions,
  type QuizQuestion,
} from "./csQuiz.js";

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
  {
    userId: "10000000-0000-4000-8000-000000000003",
    username: "Three",
    level: 1,
    domain: "testing",
  },
];

function fixtureQuestions(): QuizQuestion[] {
  const tiers = [
    ...Array.from({ length: 8 }, () => ({
      difficulty: "easy" as const,
      answer: "easy answer",
    })),
    ...Array.from({ length: 9 }, () => ({
      difficulty: "medium" as const,
      answer: "medium answer",
    })),
    ...Array.from({ length: 14 }, () => ({
      difficulty: "hard" as const,
      answer: "hard answer",
    })),
  ];
  return tiers.map(({ difficulty, answer }, index) => ({
    id: `q-${String(index + 1).padStart(4, "0")}`,
    text: `Fixture question ${index + 1}?`,
    difficulty,
    answers: [answer, `${answer} alias`],
    active: true,
  }));
}

function createGame(
  playerList = players.slice(0, 2),
  questions = fixtureQuestions(),
) {
  const roomEvents: Array<{ event: string; payload: Record<string, unknown> }> =
    [];
  const playerEvents: Array<{
    userId: string;
    event: string;
    payload: Record<string, unknown>;
  }> = [];
  const ended: Array<{ results: GameResult[]; reason: string }> = [];
  const events: GameEvents = {
    room: (event, payload) =>
      roomEvents.push({ event, payload: payload as Record<string, unknown> }),
    player: (userId, event, payload) =>
      playerEvents.push({
        userId,
        event,
        payload: payload as Record<string, unknown>,
      }),
    status: () => undefined,
    end: (results, reason) => ended.push({ results, reason }),
  };
  const game = new CsQuizGame(events, questions, 451);
  const startAt = Date.now() + 3000;
  game.start(playerList, { timerSeconds: null }, startAt);
  vi.setSystemTime(startAt);
  game.tick(startAt);
  return { game, roomEvents, playerEvents, ended };
}

function questionEvent(
  roomEvents: Array<{ event: string; payload: Record<string, unknown> }>,
) {
  return roomEvents.filter((event) => event.event === "game:question").at(-1)!
    .payload;
}

function submitCorrect(
  game: CsQuizGame,
  roomEvents: Array<{ event: string; payload: Record<string, unknown> }>,
  userId: string,
) {
  const difficulty = questionEvent(roomEvents).difficulty;
  game.onPlayerEvent(userId, { text: `${difficulty} answer` });
}

function moveToNextQuestion(
  game: CsQuizGame,
  roomEvents: Array<{ event: string; payload: Record<string, unknown> }>,
) {
  const round = roomEvents
    .filter((event) => event.event === "game:round")
    .at(-1)!.payload;
  const nextAt = round.nextAt as number;
  vi.setSystemTime(nextAt);
  game.tick(nextAt);
}

function timeOutCurrentRound(
  game: CsQuizGame,
  roomEvents: Array<{ event: string; payload: Record<string, unknown> }>,
) {
  const question = questionEvent(roomEvents);
  const endsAt = question.endsAt as number;
  vi.setSystemTime(endsAt);
  game.tick(endsAt);
  moveToNextQuestion(game, roomEvents);
}

afterEach(() => vi.useRealTimers());

describe("CS Quiz answer matching", () => {
  it("normalizes case, repeated spaces, punctuation, and digits", () => {
    expect(normalizeAnswer("  HTTP/2   Server!  ")).toBe("http2 server");
  });
  it("matches listed aliases and rejects unlisted acronyms", () => {
    expect(answerMatches("R.A.M.!", ["ram", "random access memory"])).toBe(
      true,
    );
    expect(answerMatches("CPU", ["central processing unit"])).toBe(false);
  });
});

describe("CsQuizGame", () => {
  it("uses the requested question ramp and does not repeat questions", () => {
    vi.useFakeTimers();
    const { game, roomEvents } = createGame();
    for (let number = 1; number <= 25; number += 1) {
      const payload = questionEvent(roomEvents);
      expect(payload.questionNumber).toBe(number);
      expect(payload.difficulty).toBe(quizDifficultyForQuestion(number));
      expect(payload.points).toBe(number <= 8 ? 1 : number <= 17 ? 2 : 3);
      timeOutCurrentRound(game, roomEvents);
    }
    const selected = roomEvents
      .filter((event) => event.event === "game:question")
      .map((event) => event.payload.text);
    expect(new Set(selected).size).toBe(selected.length);
  });

  it("awards the first processed correct answer and ignores later answers", () => {
    vi.useFakeTimers();
    const { game, roomEvents } = createGame();
    submitCorrect(game, roomEvents, players[0].userId);
    submitCorrect(game, roomEvents, players[1].userId);
    expect(
      roomEvents.filter((event) => event.event === "game:round").at(-1)
        ?.payload,
    ).toMatchObject({ winnerId: players[0].userId, pointsAwarded: 1 });
    expect(
      game.getResults().find((player) => player.userId === players[0].userId)
        ?.score,
    ).toBe(1);
    expect(
      game.getResults().find((player) => player.userId === players[1].userId)
        ?.score,
    ).toBe(0);
  });

  it("locks only the player who answered incorrectly for two seconds", () => {
    vi.useFakeTimers();
    const { game, roomEvents, playerEvents } = createGame();
    game.onPlayerEvent(players[0].userId, { text: "wrong guess" });
    expect(playerEvents.at(-1)?.payload.lockedUntil).toBe(Date.now() + 2000);
    submitCorrect(game, roomEvents, players[0].userId);
    submitCorrect(game, roomEvents, players[1].userId);
    expect(game.getResults()[0].userId).toBe(players[1].userId);
  });

  it("broadcasts server-authoritative correct-answer counts", () => {
    vi.useFakeTimers();
    const { game, roomEvents } = createGame();
    submitCorrect(game, roomEvents, players[0].userId);
    const payload = roomEvents
      .filter((event) => event.event === "game:scores")
      .at(-1)?.payload;
    expect(payload).toMatchObject({
      players: [
        { userId: players[0].userId, points: 1, correctAnswers: 1 },
        { userId: players[1].userId, points: 0, correctAnswers: 0 },
      ],
    });
  });

  it("reveals the first alias after a timeout and awards no points", () => {
    vi.useFakeTimers();
    const { game, roomEvents } = createGame();
    vi.setSystemTime(questionEvent(roomEvents).endsAt as number);
    game.tick(Date.now());
    expect(
      roomEvents.filter((event) => event.event === "game:round").at(-1)
        ?.payload,
    ).toMatchObject({
      winnerId: null,
      answer: "easy answer",
      pointsAwarded: 0,
    });
    expect(game.getResults().every((result) => result.score === 0)).toBe(true);
  });

  it("awards medium and hard point values and ends when a player reaches ten", () => {
    vi.useFakeTimers();
    const { game, roomEvents, ended } = createGame();
    for (let number = 1; number <= 9; number += 1) {
      submitCorrect(game, roomEvents, players[0].userId);
      if (number < 9) moveToNextQuestion(game, roomEvents);
    }
    expect(game.isFinished()).toBe(true);
    expect(game.getResults()[0].score).toBe(10);
    expect(ended[0].reason).toBe("completed");
    expect(
      roomEvents
        .filter((event) => event.event === "game:round")
        .map((event) => event.payload.pointsAwarded),
    ).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 2]);
  });

  it("plays three hard sudden-death rounds at the question cap and breaks the tie on a correct answer", () => {
    vi.useFakeTimers();
    const { game, roomEvents } = createGame();
    submitCorrect(game, roomEvents, players[0].userId);
    moveToNextQuestion(game, roomEvents);
    submitCorrect(game, roomEvents, players[1].userId);
    moveToNextQuestion(game, roomEvents);
    for (let number = 3; number <= 25; number += 1)
      timeOutCurrentRound(game, roomEvents);
    expect(questionEvent(roomEvents).difficulty).toBe("hard");
    expect(questionEvent(roomEvents).questionNumber).toBe(26);
    submitCorrect(game, roomEvents, players[0].userId);
    expect(game.isFinished()).toBe(true);
    expect(game.getResults()[0].userId).toBe(players[0].userId);
  });

  it("uses score-reached time after three undecided sudden-death rounds", () => {
    vi.useFakeTimers();
    const { game, roomEvents } = createGame();
    submitCorrect(game, roomEvents, players[0].userId);
    moveToNextQuestion(game, roomEvents);
    submitCorrect(game, roomEvents, players[1].userId);
    moveToNextQuestion(game, roomEvents);
    for (let number = 3; number <= 28; number += 1)
      timeOutCurrentRound(game, roomEvents);
    expect(game.isFinished()).toBe(true);
    expect(game.getResults().map((result) => result.userId)).toEqual([
      players[0].userId,
      players[1].userId,
    ]);
  });

  it("ends at the 25-question cap when first place is not tied", () => {
    vi.useFakeTimers();
    const { game, roomEvents } = createGame();
    submitCorrect(game, roomEvents, players[0].userId);
    moveToNextQuestion(game, roomEvents);
    for (let number = 2; number <= 25; number += 1)
      timeOutCurrentRound(game, roomEvents);
    expect(game.isFinished()).toBe(true);
    expect(
      roomEvents.filter((event) => event.event === "game:question"),
    ).toHaveLength(25);
    expect(game.getResults()[0].userId).toBe(players[0].userId);
  });

  it("ranks forfeits last and awards a default win to the last player standing", () => {
    vi.useFakeTimers();
    const setup = createGame();
    submitCorrect(setup.game, setup.roomEvents, players[1].userId);
    setup.game.forfeit(players[1].userId);
    expect(setup.game.isFinished()).toBe(true);
    expect(setup.ended[0].reason).toBe("default_win");
    expect(setup.game.getResults().map((result) => result.userId)).toEqual([
      players[0].userId,
      players[1].userId,
    ]);
    expect(setup.game.getResults()[1].forfeited).toBe(true);

    const withThreePlayers = createGame(players);
    submitCorrect(
      withThreePlayers.game,
      withThreePlayers.roomEvents,
      players[1].userId,
    );
    withThreePlayers.game.forfeit(players[1].userId);
    expect(withThreePlayers.game.getResults().at(-1)?.forfeited).toBe(true);
  });

  it("keeps answers and aliases out of the client game view", () => {
    vi.useFakeTimers();
    const { game } = createGame();
    const view = JSON.stringify(game.getView(players[0].userId));
    expect(view).toContain("Fixture question");
    expect(view).not.toContain("easy answer");
    expect(view).not.toContain("answers");
  });

  it("loads and validates the checked-in question bank", () => {
    const questions = loadQuizQuestions();
    expect(questions).toHaveLength(100);
    expect(validateQuizQuestions(questions)).toHaveLength(100);
    expect(() =>
      validateQuizQuestions([
        { ...questions[0], answers: ["RAM!"] },
        ...questions.slice(1),
      ]),
    ).toThrow();
  });
});
