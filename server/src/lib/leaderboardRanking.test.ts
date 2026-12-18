import { describe, expect, it } from "vitest";
import {
  createLeaderboardResponse,
  type LeaderboardProfile,
} from "./leaderboardRanking.js";

function profile(
  overrides: Partial<LeaderboardProfile> = {},
): LeaderboardProfile {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    username: "PlayerOne",
    domain: "python-dev",
    xp: 100,
    level: 5,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("global leaderboard ranking", () => {
  it("orders by XP, then creation time, then id", () => {
    const higherXp = profile({
      username: "HigherXp",
      xp: 101,
      created_at: "2026-02-01T00:00:00Z",
    });
    const earlier = profile({
      username: "EarlierDate",
      created_at: "2025-12-31T23:59:59.000Z",
    });
    const laterId = profile({
      username: "LaterId",
      id: "00000000-0000-4000-8000-000000000003",
    });
    const earlierId = profile({
      username: "EarlierId",
      id: "00000000-0000-4000-8000-000000000002",
    });

    const response = createLeaderboardResponse(
      [earlierId, higherXp, laterId, earlier],
      null,
      0,
    );
    expect(response.top.map((entry) => entry.username)).toEqual([
      higherXp.username,
      earlier.username,
      earlierId.username,
      laterId.username,
    ]);
  });

  it("calculates the real rank and leaves zero-XP players unranked", () => {
    const rankedPlayer = createLeaderboardResponse([], profile(), 50).me;
    const zeroXpPlayer = createLeaderboardResponse(
      [],
      profile({ xp: 0 }),
      0,
    ).me;
    expect(rankedPlayer?.rank).toBe(51);
    expect(zeroXpPlayer?.rank).toBeNull();
  });

  it("excludes zero-XP players and returns a rankless own entry at zero XP", () => {
    const zeroXp = profile({ username: "NoXP", xp: 0 });
    const response = createLeaderboardResponse([zeroXp, profile()], zeroXp, 0);

    expect(response.top).toHaveLength(1);
    expect(response.top[0]?.username).toBe("PlayerOne");
    expect(response.me).toMatchObject({
      username: "NoXP",
      rank: null,
      inTop: false,
    });
  });

  it("returns only public fields", () => {
    const privateProfile = {
      ...profile(),
      email: "private@example.test",
      role: "admin",
    };
    const response = createLeaderboardResponse(
      [privateProfile],
      privateProfile,
      0,
    );

    expect(response.top[0]).toEqual({
      rank: 1,
      username: "PlayerOne",
      domain: "python-dev",
      level: 5,
      title: "Challenger",
      xp: 100,
    });
    expect(response.me).not.toHaveProperty("email");
    expect(response.me).not.toHaveProperty("role");
    expect(response.me).not.toHaveProperty("id");
  });
});
