import { z } from "zod";
import { domainIdSchema } from "./domains.js";
import {
  GAME_MODES,
  ROOM_CODE_PATTERN,
  ROOM_SIZES,
  TIMER_OPTIONS,
  QUIZ_MAX_ANSWER_LENGTH,
  MATH_MAX_ANSWER_LENGTH,
} from "./constants.js";

export const SOCKET_EVENTS = {
  roomCreate: "room:create",
  roomJoin: "room:join",
  roomLeave: "room:leave",
  roomLeft: "room:left",
  roomKick: "room:kick",
  roomKicked: "room:kicked",
  roomClosed: "room:closed",
  roomStart: "room:start",
  roomChangeGame: "room:changeGame",
  roomRematch: "room:rematch",
  roomState: "room:state",
  roomSync: "room:sync",
  error: "error",
  gameProgress: "game:progress",
  gameCountdown: "game:countdown",
  gameText: "game:text",
  gameEnd: "game:end",
  gameQuestion: "game:question",
  gameAnswer: "game:answer",
  gameAnswerResult: "game:answerResult",
  gameRound: "game:round",
  gameScores: "game:scores",
  gameProblem: "game:problem",
  gameMathResult: "game:mathResult",
} as const;

const roomSizeSchema = z.union([
  z.literal(ROOM_SIZES[0]),
  z.literal(ROOM_SIZES[1]),
  z.literal(ROOM_SIZES[2]),
]);

const timerSchema = z.union([
  z.literal(TIMER_OPTIONS[0]),
  z.literal(TIMER_OPTIONS[1]),
  z.literal(TIMER_OPTIONS[2]),
]);

export const roomCreateSchema = z.discriminatedUnion("mode", [
  z
    .object({
      mode: z.literal("math-duel"),
      size: z.literal(2),
      timerSeconds: timerSchema,
    })
    .strict(),
  z
    .object({
      mode: z.literal("type-battle"),
      size: roomSizeSchema,
      timerSeconds: timerSchema,
    })
    .strict(),
  z
    .object({
      mode: z.literal("cs-quiz"),
      size: roomSizeSchema,
      timerSeconds: z.null(),
    })
    .strict(),
]);

export const roomJoinSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(ROOM_CODE_PATTERN, "Enter a valid 6-character room code."),
  })
  .strict();

export const roomLeaveSchema = z
  .object({
    membership: z
      .object({
        roomId: z.string().uuid(),
        version: z.number().int().positive(),
      })
      .strict()
      .optional(),
  })
  .strict();
export const roomKickSchema = z.object({ userId: z.string().uuid() }).strict();
const roomRevision = z
  .object({
    roomId: z.string().uuid(),
    version: z.number().int().positive(),
  })
  .strict();
const gameModeSchema = z.enum(
  GAME_MODES.map(({ id }) => id) as [
    (typeof GAME_MODES)[number]["id"],
    ...(typeof GAME_MODES)[number]["id"][],
  ],
);
export const roomChangeGameSchema = roomRevision
  .extend({
    mode: gameModeSchema,
    timerSeconds: timerSchema.nullable(),
  })
  .refine(
    ({ mode, timerSeconds }) =>
      (mode === "cs-quiz") === (timerSeconds === null),
    "Invalid duration for this game.",
  );
export type RoomChangeGamePayload = z.infer<typeof roomChangeGameSchema>;
export const roomStartSchema = z
  .object({ expected: roomRevision.optional() })
  .strict();
export const roomRematchSchema = z
  .object({ matchId: z.string().uuid().optional() })
  .strict();
export const gameProgressRequestSchema = z
  .object({
    correctChars: z.number().int().min(0),
    matchId: z
      .string({
        error: "Type Battle requires a match ID. Refresh this tab to continue.",
      })
      .uuid(),
  })
  .strict();
export const gameCountdownSchema = z
  .object({
    startsAt: z.number().int(),
    serverNow: z.number().int(),
    durationSeconds: timerSchema.nullable(),
  })
  .strict();
export const gameTextSchema = z
  .object({
    startIndex: z.number().int().min(0),
    text: z.string().min(1),
  })
  .strict();
export const gameProgressSchema = z
  .object({
    players: z.array(
      z
        .object({
          userId: z.string().uuid(),
          correctChars: z.number().int().min(0),
          wpm: z.number().min(0),
        })
        .strict(),
    ),
    leaderId: z.string().uuid().nullable(),
  })
  .strict();
const gameEndResultSchema = z
  .object({
    userId: z.string().uuid(),
    username: z.string(),
    score: z.number().int().min(0),
    wpm: z.number().min(0).nullable(),
    placement: z.number().int().min(1),
    forfeited: z.boolean(),
    mathStats: z
      .object({
        problemsSolved: z.number().int().min(0),
        incorrectAnswers: z.number().int().min(0),
        accuracy: z.number().min(0).max(100),
        bestStreak: z.number().int().min(0),
      })
      .strict()
      .optional(),
    left: z.boolean().optional(),
  })
  .strict();

export const gameEndSchema = z.discriminatedUnion("xpSaved", [
  z
    .object({
      xpSaved: z.literal(true),
      results: z.array(
        gameEndResultSchema.extend({
          xpAwarded: z.number().int().min(0),
          totalXp: z.number().int().min(0),
          levelBefore: z.number().int().min(1),
          levelAfter: z.number().int().min(1),
          newBadges: z.array(z.string().min(1)),
        }),
      ),
    })
    .strict(),
  z
    .object({
      xpSaved: z.literal(false),
      results: z.array(
        gameEndResultSchema.extend({ newBadges: z.array(z.string().min(1)) }),
      ),
    })
    .strict(),
]);

export const gameQuestionSchema = z
  .object({
    questionNumber: z.number().int().min(1),
    text: z.string().min(1),
    difficulty: z.enum(["easy", "medium", "hard"]),
    points: z.number().int().min(1),
    endsAt: z.number().int(),
    serverNow: z.number().int(),
  })
  .strict();
export const gameAnswerSchema = z
  .object({
    matchId: z.string().uuid().optional(),
    text: z
      .string()
      .min(1)
      .max(QUIZ_MAX_ANSWER_LENGTH)
      .refine((text) => text.trim().length > 0, "Answer cannot be empty."),
  })
  .strict();

export const mathAnswerSchema = z
  .object({
    matchId: z.string().uuid(),
    problemId: z.string().uuid(),
    attemptToken: z.string().uuid(),
    text: z
      .string()
      .trim()
      .min(1)
      .max(MATH_MAX_ANSWER_LENGTH)
      .regex(/^[0-9]+$/, "Use digits only."),
  })
  .strict();

export const gameProblemSchema = z
  .object({
    matchId: z.string().uuid(),
    problemId: z.string().uuid(),
    attemptToken: z.string().uuid(),
    problemNumber: z.number().int().min(1),
    text: z.string().min(1),
    streak: z.number().int().min(0),
    multiplier: z.union([z.literal(1), z.literal(1.5), z.literal(2)]),
    lockedUntil: z.number().int(),
    availableAt: z.number().int(),
    endsAt: z.number().int(),
    serverNow: z.number().int(),
  })
  .strict();

export const gameMathResultSchema = z
  .object({
    matchId: z.string().uuid(),
    problemId: z.string().uuid(),
    correct: z.boolean(),
    pointsAwarded: z.number().int().min(0),
  })
  .strict();
export type MathAnswer = z.infer<typeof mathAnswerSchema>;
export type GameProblem = z.infer<typeof gameProblemSchema>;
export type GameMathResult = z.infer<typeof gameMathResultSchema>;
export const gameAnswerResultSchema = z
  .object({
    correct: z.literal(false),
    lockedUntil: z.number().int(),
  })
  .strict();
export const gameRoundSchema = z
  .object({
    winnerId: z.string().uuid().nullable(),
    answer: z.string().min(1),
    pointsAwarded: z.number().int().min(0),
    scores: z.array(
      z
        .object({
          userId: z.string().uuid(),
          points: z.number().int().min(0),
          correctAnswers: z.number().int().min(0),
        })
        .strict(),
    ),
    nextAt: z.number().int(),
  })
  .strict();
export const gameScoresSchema = z
  .object({
    players: z.array(
      z
        .object({
          userId: z.string().uuid(),
          points: z.number().int().min(0),
          correctAnswers: z.number().int().min(0),
        })
        .strict(),
    ),
  })
  .strict();
export const matchEndReasonSchema = z.enum([
  "completed",
  "forfeit",
  "default_win",
]);

export const roomPlayerSchema = z.object({
  userId: z.string().uuid(),
  username: z.string(),
  level: z.number().int().min(1),
  domain: domainIdSchema,
  isHost: z.boolean(),
  connected: z.boolean(),
  forfeited: z.boolean().optional(),
});

export const roomStateSchema = z.object({
  roomId: z.string().uuid(),
  matchId: z.string().optional(),
  version: z.number().int().min(1),
  code: z.string().regex(ROOM_CODE_PATTERN),
  hostId: z.string().uuid(),
  mode: gameModeSchema,
  size: roomSizeSchema,
  timerSeconds: timerSchema.nullable(),
  status: z.enum(["lobby", "countdown", "playing", "results"]),
  players: z.array(roomPlayerSchema),
  notice: z.string().nullable().optional(),
});

export const roomClosedSchema = z.object({
  roomId: z.string().uuid(),
  code: z.string().regex(ROOM_CODE_PATTERN),
  reason: z.enum(["idle", "empty", "ended"]),
});

export const socketErrorCodeSchema = z.enum([
  "INVALID",
  "RATE_LIMITED",
  "SERVER_BUSY",
  "ALREADY_IN_ROOM",
  "NOT_IN_ROOM",
  "ROOM_NOT_FOUND",
  "ROOM_FULL",
  "ROOM_STARTED",
  "BANNED",
  "NOT_HOST",
  "WRONG_STATE",
  "NEED_PLAYERS",
  "PLAYERS_RECONNECTING",
]);

export const socketErrorSchema = z.object({
  code: socketErrorCodeSchema,
  message: z.string(),
});

export type RoomCreatePayload = z.infer<typeof roomCreateSchema>;
export type RoomJoinPayload = z.infer<typeof roomJoinSchema>;
export type GameProgressRequest = z.infer<typeof gameProgressRequestSchema>;
export type GameCountdown = z.infer<typeof gameCountdownSchema>;
export type GameText = z.infer<typeof gameTextSchema>;
export type GameProgress = z.infer<typeof gameProgressSchema>;
export type GameEnd = z.infer<typeof gameEndSchema>;
export type GameQuestion = z.infer<typeof gameQuestionSchema>;
export type GameAnswer = z.infer<typeof gameAnswerSchema>;
export type GameAnswerResult = z.infer<typeof gameAnswerResultSchema>;
export type GameRound = z.infer<typeof gameRoundSchema>;
export type GameScores = z.infer<typeof gameScoresSchema>;
export type MatchEndReason = z.infer<typeof matchEndReasonSchema>;
export type RoomPlayer = z.infer<typeof roomPlayerSchema>;
export type RoomState = z.infer<typeof roomStateSchema>;
export type SocketErrorCode = z.infer<typeof socketErrorCodeSchema>;
export type SocketError = z.infer<typeof socketErrorSchema>;

export type RoomActionAck<
  T extends Record<string, unknown> = Record<string, never>,
> = ({ ok: true } & T) | { ok: false; code: SocketErrorCode; message: string };

export interface ClientToServerEvents {
  "room:create": (
    payload: RoomCreatePayload,
    acknowledge?: (
      result: RoomActionAck<{ code: string; snapshot: RoomState }>,
    ) => void,
  ) => void;
  "room:join": (
    payload: RoomJoinPayload,
    acknowledge?: (result: RoomActionAck<{ snapshot: RoomState }>) => void,
  ) => void;
  "room:leave": (
    payload: z.infer<typeof roomLeaveSchema>,
    acknowledge?: (
      result: RoomActionAck<{ snapshot: RoomState | null }>,
    ) => void,
  ) => void;
  "room:kick": (
    payload: { userId: string },
    acknowledge?: (result: RoomActionAck<{ snapshot: RoomState }>) => void,
  ) => void;
  "room:start": (
    payload: z.infer<typeof roomStartSchema>,
    acknowledge?: (result: RoomActionAck<{ snapshot: RoomState }>) => void,
  ) => void;
  "room:changeGame": (
    payload: RoomChangeGamePayload,
    acknowledge?: (result: RoomActionAck<{ snapshot: RoomState }>) => void,
  ) => void;
  "room:rematch": (
    payload: z.infer<typeof roomRematchSchema>,
    acknowledge?: (result: RoomActionAck<{ snapshot: RoomState }>) => void,
  ) => void;
  "room:sync": (
    acknowledge?: (
      result: RoomActionAck<{ snapshot: RoomState | null }>,
    ) => void,
  ) => void;
  "game:progress": (payload: GameProgressRequest) => void;
  "game:answer": (payload: GameAnswer | MathAnswer) => void;
}

export interface ServerToClientEvents {
  "room:state": (state: RoomState) => void;
  "room:left": (payload: {
    roomId: string;
    code: string;
    version: number;
  }) => void;
  "room:kicked": (payload: {
    roomId: string;
    code: string;
    message: string;
  }) => void;
  "room:closed": (payload: z.infer<typeof roomClosedSchema>) => void;
  error: (error: SocketError) => void;
  "game:countdown": (payload: GameCountdown, matchId?: string) => void;
  "game:text": (payload: GameText, matchId?: string) => void;
  "game:progress": (payload: GameProgress, matchId?: string) => void;
  "game:end": (payload: GameEnd, matchId?: string) => void;
  "game:question": (payload: GameQuestion, matchId?: string) => void;
  "game:answerResult": (payload: GameAnswerResult, matchId?: string) => void;
  "game:round": (payload: GameRound, matchId?: string) => void;
  "game:scores": (payload: GameScores, matchId?: string) => void;
  "game:problem": (payload: GameProblem, matchId?: string) => void;
  "game:mathResult": (payload: GameMathResult, matchId?: string) => void;
}
