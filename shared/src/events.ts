import { z } from "zod";
import { domainIdSchema } from "./domains.js";
import {
  GAME_MODES,
  ROOM_CODE_PATTERN,
  ROOM_SIZES,
  TIMER_OPTIONS,
} from "./constants.js";

export const SOCKET_EVENTS = {
  roomCreate: "room:create",
  roomJoin: "room:join",
  roomLeave: "room:leave",
  roomStart: "room:start",
  roomRematch: "room:rematch",
  roomState: "room:state",
  error: "error",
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

export const roomCreateSchema = z
  .object({
    mode: z.enum(GAME_MODES.map((mode) => mode.id) as ["type-battle"]),
    size: roomSizeSchema,
    timerSeconds: timerSchema,
  })
  .strict();

export const roomJoinSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(ROOM_CODE_PATTERN, "Enter a valid 6-character room code."),
  })
  .strict();

export const roomLeaveSchema = z.object({}).strict();
export const roomStartSchema = z.object({}).strict();
export const roomRematchSchema = z.object({}).strict();

export const roomPlayerSchema = z.object({
  userId: z.string().uuid(),
  username: z.string(),
  level: z.number().int().min(1),
  domain: domainIdSchema,
  isHost: z.boolean(),
  connected: z.boolean(),
});

export const roomStateSchema = z.object({
  code: z.string().regex(ROOM_CODE_PATTERN),
  hostId: z.string().uuid(),
  mode: z.enum(GAME_MODES.map((mode) => mode.id) as ["type-battle"]),
  size: roomSizeSchema,
  timerSeconds: timerSchema,
  status: z.enum(["lobby", "countdown", "playing", "results"]),
  players: z.array(roomPlayerSchema),
});

export const socketErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "RATE_LIMITED",
  "ROOM_NOT_FOUND",
  "ROOM_FULL",
  "MATCH_STARTED",
  "ALREADY_IN_ROOM",
  "NOT_HOST",
  "NOT_ENOUGH_PLAYERS",
  "NOT_IN_ROOM",
  "GAMES_NOT_BUILT_YET",
  "ROOM_ENDED",
  "INTERNAL_ERROR",
]);

export const socketErrorSchema = z.object({
  code: socketErrorCodeSchema,
  message: z.string(),
});

export type RoomCreatePayload = z.infer<typeof roomCreateSchema>;
export type RoomJoinPayload = z.infer<typeof roomJoinSchema>;
export type RoomPlayer = z.infer<typeof roomPlayerSchema>;
export type RoomState = z.infer<typeof roomStateSchema>;
export type SocketErrorCode = z.infer<typeof socketErrorCodeSchema>;
export type SocketError = z.infer<typeof socketErrorSchema>;

export interface ClientToServerEvents {
  "room:create": (payload: RoomCreatePayload) => void;
  "room:join": (payload: RoomJoinPayload) => void;
  "room:leave": (payload: Record<string, never>) => void;
  "room:start": (payload: Record<string, never>) => void;
  "room:rematch": (payload: Record<string, never>) => void;
}

export interface ServerToClientEvents {
  "room:state": (state: RoomState) => void;
  error: (error: SocketError) => void;
}
