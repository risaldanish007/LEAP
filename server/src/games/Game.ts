import type { RoomPlayer, TimerOptions } from "@leap/shared";
import type { MatchEndReason } from "@leap/shared";

export type GamePlayer = Pick<
  RoomPlayer,
  "userId" | "username" | "level" | "domain"
>;
export interface GameResult {
  userId: string;
  username: string;
  correctChars: number;
  wpm: number;
  placement: number;
  forfeited: boolean;
}

export interface GameEvents {
  room(event: "game:countdown" | "game:progress", payload: unknown): void;
  player(userId: string, event: "game:text", payload: unknown): void;
  status(status: "countdown" | "playing" | "results"): void;
  end(results: GameResult[], endReason: MatchEndReason): void;
}

export interface Game {
  readonly matchId: string;
  start(
    players: GamePlayer[],
    options: { timerSeconds: TimerOptions },
    startsAt: number,
  ): void;
  onPlayerEvent(playerId: string, event: unknown): void;
  tick(nowMs: number): void;
  getView(playerId: string): {
    countdown?: unknown;
    text?: unknown;
    progress?: unknown;
  };
  isFinished(): boolean;
  getResults(): GameResult[];
  forfeit(playerId: string): void;
}

export type GameFactory = (events: GameEvents) => Game;
