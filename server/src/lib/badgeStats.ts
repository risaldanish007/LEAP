import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const statsSchema = z.object({
  bestWpm: z.number().int().min(0),
  winsByMode: z.object({
    "type-battle": z.number().int().min(0),
    "cs-quiz": z.number().int().min(0),
  }),
});

export async function loadBadgeStats(client: SupabaseClient, userId: string) {
  const [existing, math] = await Promise.all([
    client.rpc("leap_user_badge_stats", { p_user_id: userId }),
    // MatchSaveService only saves matches with at least two real participants.
    // Count from persisted results, keeping the existing database schema/RPC.
    client
      .from("match_players")
      .select("match_id, matches!inner(mode, end_reason)", {
        count: "exact",
        head: true,
      })
      .eq("user_id", userId)
      .eq("placement", 1)
      .eq("forfeited", false)
      .eq("matches.mode", "math-duel")
      .eq("matches.end_reason", "completed"),
  ]);
  if (existing.error) throw existing.error;
  if (math.error) throw math.error;
  const stats = statsSchema.parse(existing.data);
  return {
    ...stats,
    winsByMode: { ...stats.winsByMode, "math-duel": math.count ?? 0 },
  };
}
