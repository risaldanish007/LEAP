export const ROOM_SIZES = [2, 4, 6] as const;
export const ROOM_CODE_LENGTH = 6;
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
export const DOMAIN_CHANGE_COOLDOWN_DAYS = 30;

export const GAME_MODES = [{ id: "type-battle", name: "Type Battle" }] as const;

export type GameMode = (typeof GAME_MODES)[number]["id"];
