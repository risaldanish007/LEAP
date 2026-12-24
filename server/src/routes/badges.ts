import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../lib/auth.js";
import { createRateLimiter } from "../lib/rateLimit.js";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";

const statsSchema = z.object({
  bestWpm: z.number().int().min(0),
  winsByMode: z.object({
    "type-battle": z.number().int().min(0),
    "cs-quiz": z.number().int().min(0),
  }),
});
const earnedSchema = z.array(
  z.object({
    badge_id: z.string(),
    earned_at: z.string().datetime({ offset: true }),
  }),
);
export const badgesRouter = Router();
badgesRouter.use(requireAuth);
badgesRouter.get(
  "/badges/me",
  createRateLimiter(30, 60_000),
  async (_request, response) => {
    const userId = response.locals.userId as string;
    const parsedRequest = z.object({}).strict().safeParse(_request.query);
    if (!parsedRequest.success) {
      response.status(400).json({ error: "Invalid request." });
      return;
    }
    const [earnedResult, statsResult] = await Promise.all([
      supabaseAdmin
        .from("user_badges")
        .select("badge_id, earned_at")
        .eq("user_id", userId),
      supabaseAdmin.rpc("leap_user_badge_stats", { p_user_id: userId }),
    ]);
    const earned = earnedSchema.safeParse(earnedResult.data ?? []);
    const stats = statsSchema.safeParse(statsResult.data);
    if (
      earnedResult.error ||
      statsResult.error ||
      !earned.success ||
      !stats.success
    ) {
      response.status(500).json({ error: "Could not load badges." });
      return;
    }
    response.json({
      earned: earned.data.map((row) => ({
        badgeId: row.badge_id,
        earnedAt: row.earned_at,
      })),
      stats: stats.data,
    });
  },
);
