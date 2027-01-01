import { z } from "zod";
import {
  calculateXp,
  levelFromXp,
  type MatchEndReason,
  type RoomCreatePayload,
} from "@leap/shared";
import type { GameResult } from "./Game.js";

export interface MatchSaveInput {
  matchId: string;
  mode: RoomCreatePayload["mode"];
  roomSize: RoomCreatePayload["size"];
  durationSeconds: RoomCreatePayload["timerSeconds"];
  endReason: MatchEndReason;
  endedAt: string;
  startedAt: string;
  playerCountAtStart: number;
  players: readonly GameResult[];
}

export interface SavedPlayerXp {
  userId: string;
  xpAwarded: number;
  totalXp: number;
  levelBefore: number;
  levelAfter: number;
  newBadges: string[];
}

export interface MatchSaveOutcome {
  xpSaved: boolean;
  players: SavedPlayerXp[];
}

interface RpcError {
  message: string;
}

interface RpcResponse {
  data: unknown;
  error: RpcError | null;
}

export interface MatchRpcClient {
  rpc(
    name: "award_match_results",
    args: { payload: Record<string, unknown> },
  ): PromiseLike<RpcResponse>;
}

const rpcResultSchema = z.object({
  players: z.array(
    z.object({
      user_id: z.string().uuid(),
      total_xp: z.number().int().min(0),
      level: z.number().int().min(1),
      xp_awarded: z.number().int().min(0),
    }),
  ),
});

const MAX_ATTEMPTS = 3;
const TOTAL_SAVE_LIMIT_MS = 5_000;
const ATTEMPT_TIMEOUT_MS = 1_500;
const RETRY_DELAY_MS = 100;

export class MatchSaveService {
  private readonly rpcClient: MatchRpcClient;

  constructor(
    rpcClient: MatchRpcClient,
    private readonly awardBadges?: (userId: string) => Promise<string[]>,
  ) {
    this.rpcClient = rpcClient;
  }

  async save(input: MatchSaveInput): Promise<MatchSaveOutcome> {
    if (input.playerCountAtStart < 2 || input.players.length < 2) {
      return { xpSaved: false, players: [] };
    }

    const payload = createRpcPayload(input);
    const deadline = Date.now() + TOTAL_SAVE_LIMIT_MS;
    let lastError: unknown = new Error("Match save did not complete.");

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      try {
        const response = await this.rpcWithTimeout(
          payload,
          Math.min(ATTEMPT_TIMEOUT_MS, remainingMs),
        );
        if (response.error) throw new Error(response.error.message);
        const parsed = rpcResultSchema.safeParse(response.data);
        if (!parsed.success) {
          throw new Error("Match save returned an invalid response.");
        }
        const returnedIds = new Set(
          parsed.data.players.map((player) => player.user_id),
        );
        if (
          parsed.data.players.length !== input.players.length ||
          input.players.some((player) => !returnedIds.has(player.userId))
        ) {
          throw new Error("Match save returned an incomplete player list.");
        }
        const savedPlayers = await Promise.all(
          parsed.data.players.map(async (player) => {
            let newBadges: string[] = [];
            try {
              newBadges = (await this.awardBadges?.(player.user_id)) ?? [];
            } catch (error) {
              console.error("Could not award match badges.", error);
            }
            return { player, newBadges };
          }),
        );
        return {
          xpSaved: true,
          players: savedPlayers.map(({ player, newBadges }) => ({
            userId: player.user_id,
            xpAwarded: player.xp_awarded,
            totalXp: player.total_xp,
            levelBefore: levelFromXp(
              Math.max(0, player.total_xp - player.xp_awarded),
            ),
            levelAfter: player.level,
            newBadges,
          })),
        };
      } catch (error) {
        lastError = error;
      }

      if (attempt < MAX_ATTEMPTS - 1) {
        const delayMs = Math.min(RETRY_DELAY_MS, deadline - Date.now());
        if (delayMs > 0) await delay(delayMs);
      }
    }

    console.error(
      "Could not save match results after three attempts.",
      lastError,
    );
    return { xpSaved: false, players: [] };
  }

  private async rpcWithTimeout(
    payload: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<RpcResponse> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve(this.rpcClient.rpc("award_match_results", { payload })),
        new Promise<RpcResponse>((_resolve, reject) => {
          timeout = setTimeout(
            () => reject(new Error("Match save attempt timed out.")),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
}

export function createMatchFinalizer(
  save: (input: MatchSaveInput) => Promise<MatchSaveOutcome>,
): (input: MatchSaveInput) => Promise<MatchSaveOutcome> {
  let finalized: Promise<MatchSaveOutcome> | undefined;
  return (input) => {
    finalized ??= save(input);
    return finalized;
  };
}

function createRpcPayload(input: MatchSaveInput): Record<string, unknown> {
  return {
    match_id: input.matchId,
    mode: input.mode,
    room_size: input.roomSize,
    duration_seconds: input.durationSeconds,
    end_reason: input.endReason,
    ended_at: input.endedAt,
    started_at: input.startedAt,
    players: input.players.map((player) => {
      const xp = calculateXp({
        placement: player.placement,
        roomSize: input.roomSize,
        durationSeconds: input.durationSeconds,
        forfeited: player.forfeited,
        defaultWin: input.endReason === "default_win" && player.placement === 1,
      });
      return {
        user_id: player.userId,
        score: player.score,
        wpm: player.wpm === null ? null : Math.round(player.wpm),
        correct_answers: player.correctAnswers ?? null,
        placement: player.placement,
        forfeited: player.forfeited,
        xp_with_bonus: xp.xpWithBonus,
        xp_without_bonus: xp.xpWithoutBonus,
      };
    }),
  };
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
