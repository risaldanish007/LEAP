import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { loadBadgeStats } from "./badgeStats.js";

describe("Math Duel saved badge statistics", () => {
  it("counts only saved completed first-place non-forfeits for the authenticated user", async () => {
    const requests: URL[] = [];
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url);
      if (url.pathname.endsWith("leap_user_badge_stats"))
        return new Response(
          JSON.stringify({
            bestWpm: 70,
            winsByMode: { "type-battle": 2, "cs-quiz": 3 },
          }),
        );
      expect(url.pathname).toBe("/rest/v1/match_players");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        select: "match_id,matches!inner(mode,end_reason)",
        user_id: "eq.player-id",
        placement: "eq.1",
        forfeited: "eq.false",
        "matches.mode": "eq.math-duel",
        "matches.end_reason": "eq.completed",
      });
      return new Response(null, { headers: { "content-range": "*/5" } });
    });
    const client = createClient("https://leap.test", "test-key", {
      global: { fetch },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    expect(await loadBadgeStats(client, "player-id")).toEqual({
      bestWpm: 70,
      winsByMode: { "type-battle": 2, "cs-quiz": 3, "math-duel": 5 },
    });
    expect(requests).toHaveLength(2);
  });
  it("fails instead of silently resetting badge progress on a query error", async () => {
    const client = createClient("https://leap.test", "test-key", {
      global: {
        fetch: async () =>
          new Response('{"message":"Unavailable"}', { status: 400 }),
      },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await expect(loadBadgeStats(client, "player-id")).rejects.toMatchObject({
      message: "Unavailable",
    });
  });
});
