import { z } from "zod";
import type { Request, Response } from "express";
import { domainIdSchema } from "@leap/shared";
import { createRateLimiter } from "../lib/rateLimit.js";
import {
  createLeaderboardResponse,
  type LeaderboardProfile,
} from "../lib/leaderboardRanking.js";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";

export const leaderboardQuerySchema = z.object({}).strict();
const leaderboardProfileSchema = z
  .object({
    id: z.string().uuid(),
    username: z.string(),
    domain: domainIdSchema,
    xp: z.number().int().min(0),
    level: z.number().int().min(1),
    created_at: z.string().datetime({ offset: true }),
  })
  .strict();

const leaderboardLimiter = createRateLimiter(30, 60_000);
const TOP_CACHE_MS = 5_000;
let topCache: { profiles: LeaderboardProfile[]; expiresAt: number } | null =
  null;

async function getTopProfiles(): Promise<LeaderboardProfile[]> {
  if (topCache && topCache.expiresAt > Date.now()) return topCache.profiles;

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id, username, domain, xp, level, created_at")
    .gt("xp", 0)
    .order("xp", { ascending: false })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(50);

  if (error) throw error;
  const profiles = z.array(leaderboardProfileSchema).parse(data ?? []);
  topCache = { profiles, expiresAt: Date.now() + TOP_CACHE_MS };
  return profiles;
}

export const leaderboardRateLimit = leaderboardLimiter;

export async function handleLeaderboardRequest(
  request: Request,
  response: Response,
): Promise<void> {
  const parsedQuery = leaderboardQuerySchema.safeParse(request.query);
  if (!parsedQuery.success) {
    response.status(400).json({ error: "Invalid leaderboard request." });
    return;
  }

  try {
    const userId = response.locals.userId as string;
    const [{ data: meData, error: meError }, topProfiles] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("id, username, domain, xp, level, created_at")
        .eq("id", userId)
        .maybeSingle(),
      getTopProfiles(),
    ]);

    if (meError) throw meError;
    const meProfile = meData ? leaderboardProfileSchema.parse(meData) : null;

    let playersAhead = 0;
    if (meProfile && meProfile.xp > 0) {
      const { count, error } = await supabaseAdmin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gt("xp", 0)
        .or(
          `xp.gt.${meProfile.xp},and(xp.eq.${meProfile.xp},created_at.lt.${meProfile.created_at}),and(xp.eq.${meProfile.xp},created_at.eq.${meProfile.created_at},id.lt.${meProfile.id})`,
        );
      if (error) throw error;
      playersAhead = count ?? 0;
    }

    response.json(
      createLeaderboardResponse(topProfiles, meProfile, playersAhead),
    );
  } catch {
    response.status(500).json({ error: "Could not load the leaderboard." });
  }
}
