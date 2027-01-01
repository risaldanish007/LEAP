export const ROOM_SIZES = [2, 4, 6] as const;
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_COOLDOWN_MINUTES = 10;
export const MAX_CONCURRENT_ROOMS = 200;
export const ROOM_CREATE_LIMIT = 5;
export const ROOM_JOIN_LIMIT = 10;
export const ROOM_ACTION_WINDOW_MS = 60_000;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_PATTERN = new RegExp(
  `^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`,
);
export const TIMER_OPTIONS = [30, 60, 120] as const;
export type TimerOptions = (typeof TIMER_OPTIONS)[number];
export const LOBBY_IDLE_MINUTES = 15;
export const RECONNECT_GRACE_SECONDS = 30;
export const MIN_PLAYERS_TO_START = 2;
export const GAME_COUNTDOWN_SECONDS = 3;
export const GAME_PROGRESS_THROTTLE_MS = 150;
export const TYPE_BATTLE_MAX_CHARS_PER_SECOND = 25;
export const TYPE_BATTLE_TEXT_CHUNK_WORDS = 40;
export const QUIZ_ROUND_SECONDS = 20;
export const QUIZ_WRONG_LOCKOUT_SECONDS = 2;
export const QUIZ_TARGET_SCORE = 10;
export const QUIZ_MAX_QUESTIONS = 25;
export const QUIZ_POINTS = { easy: 1, medium: 2, hard: 3 } as const;
export const QUIZ_BETWEEN_ROUNDS_MS = 3000;
export const QUIZ_MAX_ANSWER_LENGTH = 100;
export const MATH_BASE_POINTS = 10;
export const MATH_FREEZE_MS = 1000;
export const MATH_MIN_ANSWER_MS = 250;
export const MATH_MAX_ANSWER_LENGTH = 12;

export function mathMultiplier(streak: number): 1 | 1.5 | 2 {
  return streak >= 6 ? 2 : streak >= 3 ? 1.5 : 1;
}
export const DOMAIN_CHANGE_COOLDOWN_DAYS = 30;

export const GAME_MODES = [
  { id: "type-battle", name: "Type Battle" },
  { id: "cs-quiz", name: "CS Quiz" },
  { id: "math-duel", name: "Math Duel" },
] as const;

export type GameMode = (typeof GAME_MODES)[number]["id"];
