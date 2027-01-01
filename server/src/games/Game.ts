import type { GameMode, RoomPlayer, TimerOptions } from "@leap/shared";
import type { GameEnd, MatchEndReason } from "@leap/shared";

export type GamePlayer = Pick<
  RoomPlayer,
  "userId" | "username" | "level" | "domain"
>;
export interface GameResult {
  userId: string;
  username: string;
  score: number;
  wpm: number | null;
  placement: number;
  forfeited: boolean;
  correctAnswers?: number | null;
  mathStats?: GameEnd["results"][number]["mathStats"];
}

export interface GameEvents {
  room(event: string, payload: unknown): void;
  player(userId: string, event: string, payload: unknown): void;
  status(status: "countdown" | "playing" | "results"): void;
  end(results: GameResult[], endReason: MatchEndReason): void;
}

export interface Game {
  readonly matchId: string;
  /** Stop work created during initialization if the match cannot be started. */
  dispose(): void;
  start(
    players: GamePlayer[],
    options: { timerSeconds: TimerOptions | null },
    startsAt: number,
  ): void;
  onPlayerEvent(playerId: string, event: unknown): void;
  tick(nowMs: number): void;
  getView(playerId: string): {
    countdown?: unknown;
    text?: unknown;
    progress?: unknown;
    question?: unknown;
    scores?: unknown;
    round?: unknown;
    answerResult?: unknown;
    problem?: unknown;
  };
  isFinished(): boolean;
  getResults(): GameResult[];
  forfeit(playerId: string): void;
}

export type GameFactory = (mode: GameMode, events: GameEvents) => Game;
