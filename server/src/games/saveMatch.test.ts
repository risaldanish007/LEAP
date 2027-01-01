import { describe, expect, it } from "vitest";
import { levelFromXp } from "@leap/shared";
import type { GameResult } from "./Game.js";
import {
  createMatchFinalizer,
  MatchSaveService,
  type MatchRpcClient,
  type MatchSaveInput,
} from "./saveMatch.js";

const firstUser = "10000000-0000-4000-8000-000000000001";
const secondUser = "10000000-0000-4000-8000-000000000002";
const participants: GameResult[] = [
  {
    userId: firstUser,
    username: "One",
    score: 90,
    wpm: 30,
    placement: 1,
    forfeited: false,
  },
  {
    userId: secondUser,
    username: "Two",
    score: 60,
    wpm: 20,
    placement: 2,
    forfeited: false,
  },
];
const input: MatchSaveInput = {
  matchId: "20000000-0000-4000-8000-000000000001",
  mode: "type-battle",
  roomSize: 2,
  durationSeconds: 30,
  endReason: "completed",
  endedAt: "2026-12-17T12:00:00.000Z",
  startedAt: "2026-12-17T11:59:30.000Z",
  playerCountAtStart: 2,
  players: participants,
};

class FakeMatchDatabase implements MatchRpcClient {
  calls = 0;
  readonly profiles = new Map<string, { xp: number; level: number }>([
    [firstUser, { xp: 0, level: 1 }],
    [secondUser, { xp: 0, level: 1 }],
  ]);
  private readonly storedMatches = new Map<string, unknown>();

  constructor(
    private readonly options: {
      failuresBeforeCommit?: number;
      loseFirstResponseAfterCommit?: boolean;
      alwaysFail?: boolean;
    } = {},
  ) {}

  async rpc(
    _name: "award_match_results",
    { payload }: { payload: Record<string, unknown> },
  ) {
    this.calls += 1;
    const matchId = String(payload.match_id);
    const stored = this.storedMatches.get(matchId);
    if (stored) return { data: stored, error: null };
    if (this.options.alwaysFail) {
      return { data: null, error: { message: "database unavailable" } };
    }
    if (this.calls <= (this.options.failuresBeforeCommit ?? 0)) {
      return { data: null, error: { message: "temporary failure" } };
    }

    const savedPlayers: Array<Record<string, unknown>> = [];
    for (const player of payload.players as Array<Record<string, unknown>>) {
      const userId = String(player.user_id);
      const profile = this.profiles.get(userId)!;
      const xpAwarded = Number(player.xp_with_bonus);
      profile.xp += xpAwarded;
      profile.level = levelFromXp(profile.xp);
      savedPlayers.push({
        user_id: userId,
        total_xp: profile.xp,
        level: profile.level,
        xp_awarded: xpAwarded,
      });
    }
    const result = { players: savedPlayers };
    this.storedMatches.set(matchId, result);
    if (this.options.loseFirstResponseAfterCommit && this.calls === 1) {
      return { data: null, error: { message: "response lost after commit" } };
    }
    return { data: result, error: null };
  }
}

describe("MatchSaveService", () => {
  it.each([30, 60, 120] as const)(
    "persists Math Duel points and null WPM with unchanged %is XP rules",
    async (duration) => {
      let captured: Record<string, unknown> = {};
      const db = new FakeMatchDatabase();
      const rpc: MatchRpcClient = {
        rpc: (name, args) => {
          captured = args.payload;
          return db.rpc(name, args);
        },
      };
      const service = new MatchSaveService(rpc, async (id) =>
        id === firstUser ? ["badge_math_wins_01"] : [],
      );
      const result = await service.save({
        ...input,
        mode: "math-duel",
        durationSeconds: duration,
        players: participants.map((p) => ({ ...p, wpm: null })),
      });
      expect(captured).toMatchObject({
        mode: "math-duel",
        duration_seconds: duration,
        started_at: input.startedAt,
      });
      expect(captured.players).toMatchObject([
        { score: 90, wpm: null, correct_answers: null },
        { score: 60, wpm: null, correct_answers: null },
      ]);
      expect(result.players[0].xpAwarded).toBe(
        duration === 30 ? 60 : duration === 60 ? 72 : 90,
      );
      expect(result.players[1].xpAwarded).toBe(
        duration === 30 ? 20 : duration === 60 ? 24 : 30,
      );
      expect(result.players[0].newBadges).toEqual(["badge_math_wins_01"]);
    },
  );

  it("persists CS Quiz correct answers from the authoritative game result", async () => {
    let captured: Record<string, unknown> = {};
    const database = new FakeMatchDatabase();
    const rpc: MatchRpcClient = {
      rpc: (name, args) => {
        captured = args.payload;
        return database.rpc(name, args);
      },
    };
    await new MatchSaveService(rpc).save({
      ...input,
      mode: "cs-quiz",
      durationSeconds: null,
      players: participants.map((player, index) => ({
        ...player,
        wpm: null,
        correctAnswers: index === 0 ? 7 : 3,
      })),
    });

    expect(captured.players).toMatchObject([
      { correct_answers: 7, wpm: null },
      { correct_answers: 3, wpm: null },
    ]);
  });

  it("does not double-award Math Duel XP after a lost commit response", async () => {
    const db = new FakeMatchDatabase({ loseFirstResponseAfterCommit: true });
    const result = await new MatchSaveService(db).save({
      ...input,
      mode: "math-duel",
      players: participants.map((p) => ({ ...p, wpm: null })),
    });
    expect(db.calls).toBe(2);
    expect(result.players[0].totalXp).toBe(60);
  });

  it("keeps Math Duel forfeit and default-win XP flat", async () => {
    const result = await new MatchSaveService(new FakeMatchDatabase()).save({
      ...input,
      mode: "math-duel",
      durationSeconds: 120,
      endReason: "default_win",
      players: participants.map((p, i) => ({
        ...p,
        wpm: null,
        forfeited: i === 1,
      })),
    });
    expect(result.players.map((p) => p.xpAwarded)).toEqual([20, 20]);
  });
  it("succeeds on the second attempt after an initial failure", async () => {
    const database = new FakeMatchDatabase({ failuresBeforeCommit: 1 });
    const result = await new MatchSaveService(database).save(input);
    expect(database.calls).toBe(2);
    expect(result.xpSaved).toBe(true);
    expect(result.players[0]).toMatchObject({
      xpAwarded: 60,
      totalXp: 60,
      levelBefore: 1,
      levelAfter: 2,
    });
  });

  it("uses the stored RPC result after a commit whose response was lost", async () => {
    const database = new FakeMatchDatabase({
      loseFirstResponseAfterCommit: true,
    });
    const result = await new MatchSaveService(database).save(input);
    expect(database.calls).toBe(2);
    expect(database.profiles.get(firstUser)?.xp).toBe(60);
    expect(result.players[0].totalXp).toBe(60);
  });

  it("ends without XP totals when all three save attempts fail", async () => {
    const database = new FakeMatchDatabase({ alwaysFail: true });
    const originalError = console.error;
    console.error = () => undefined;
    try {
      const result = await new MatchSaveService(database).save(input);
      expect(database.calls).toBe(3);
      expect(result).toEqual({ xpSaved: false, players: [] });
    } finally {
      console.error = originalError;
    }
  });

  it("runs the save once when the same match-end trigger is received twice", async () => {
    const database = new FakeMatchDatabase();
    const saveOnce = createMatchFinalizer((saveInput) =>
      new MatchSaveService(database).save(saveInput),
    );
    const [first, second] = await Promise.all([
      saveOnce(input),
      saveOnce(input),
    ]);
    expect(first).toEqual(second);
    expect(database.calls).toBe(1);
  });

  it("does not call the RPC when the match started with one player", async () => {
    const database = new FakeMatchDatabase();
    const result = await new MatchSaveService(database).save({
      ...input,
      playerCountAtStart: 1,
      players: participants.slice(0, 1),
    });
    expect(database.calls).toBe(0);
    expect(result).toEqual({ xpSaved: false, players: [] });
  });

  it("[B-09] keeps XP saved when badge award fails", async () => {
    const database = new FakeMatchDatabase();
    const originalError = console.error;
    console.error = () => undefined;
    try {
      let attempts = 0;
      const result = await new MatchSaveService(database, async () => {
        attempts += 1;
        throw new Error("badge unavailable");
      }).save(input);
      expect(result.xpSaved).toBe(true);
      expect(
        result.players.every((player) => player.newBadges.length === 0),
      ).toBe(true);
      expect(attempts).toBe(2);
    } finally {
      console.error = originalError;
    }
  });

  it("[B-10] does not attempt badges when match save fails", async () => {
    const database = new FakeMatchDatabase({ alwaysFail: true });
    const originalError = console.error;
    console.error = () => undefined;
    try {
      let attempts = 0;
      const result = await new MatchSaveService(database, async () => {
        attempts += 1;
        return ["badge_speed_20"];
      }).save(input);
      expect(result.xpSaved).toBe(false);
      expect(attempts).toBe(0);
    } finally {
      console.error = originalError;
    }
  });
});
