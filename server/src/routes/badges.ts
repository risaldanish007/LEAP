import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../lib/auth.js";
import { createRateLimiter } from "../lib/rateLimit.js";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";
import { loadBadgeStats } from "../lib/badgeStats.js";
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
      loadBadgeStats(supabaseAdmin, userId).catch(() => null),
    ]);
    const earned = earnedSchema.safeParse(earnedResult.data ?? []);
    if (earnedResult.error || !earned.success || !statsResult) {
      response.status(500).json({ error: "Could not load badges." });
      return;
    }
    response.json({
      earned: earned.data.map((row) => ({
        badgeId: row.badge_id,
        earnedAt: row.earned_at,
      })),
      stats: statsResult,
    });
  },
);
