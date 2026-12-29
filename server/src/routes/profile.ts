import { Router } from "express";
import { z } from "zod";
import {
  DOMAIN_CHANGE_COOLDOWN_DAYS,
  domainIdSchema,
  profileDomainSchema,
  type Profile,
} from "@leap/shared";
import { requireAuth } from "../lib/auth.js";
import { checkDomainChange } from "../lib/domainChange.js";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";
import { createRateLimiter } from "../lib/rateLimit.js";
import { featuredBadgesFromQuery } from "../lib/profileData.js";
import { createProfileForUser } from "./createProfile.js";
import {
  canFeatureBadges,
  featuredBadgeSelectionSchema,
} from "../lib/featuredBadges.js";
import {
  handleLeaderboardRequest,
  leaderboardRateLimit,
} from "./leaderboard.js";

export const profileRouter = Router();

profileRouter.use(requireAuth);

const publicProfileSchema = z
  .object({
    username: z.string(),
    domain: domainIdSchema,
    level: z.number().int().min(1),
    best_wpm: z.number().int().min(0),
    featured_badges: z.array(z.string()).max(3),
  })
  .strict();

let warnedMissingFeaturedBadgesColumn = false;

async function loadFeaturedBadges(userId: string): Promise<{
  featuredBadges: string[];
  error: { code: string; message: string } | null;
}> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("featured_badges")
    .eq("id", userId)
    .maybeSingle();

  const result = featuredBadgesFromQuery(error, data?.featured_badges);
  if (result.migrationMissing) {
    if (!warnedMissingFeaturedBadgesColumn) {
      console.warn(
        "Profile featured_badges migration is not applied; returning an empty featured badge list.",
      );
      warnedMissingFeaturedBadgesColumn = true;
    }
    return { featuredBadges: result.featuredBadges, error: null };
  }
  if (result.error) return { featuredBadges: [], error: result.error };
  return {
    featuredBadges: result.featuredBadges,
    error: null,
  };
}

profileRouter.get("/leaderboard", leaderboardRateLimit, (request, response) => {
  void handleLeaderboardRequest(request, response);
});

const profileCreateRateLimit = createRateLimiter(10, 60_000);

profileRouter.get("/me", async (_request, response) => {
  const userId = response.locals.userId as string;
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select(
      "id, username, domain, domain_changed_at, xp, level, best_wpm, role, created_at",
    )
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.error("GET /api/me profile query failed", {
      code: error.code,
      message: error.message,
    });
    response.status(500).json({ error: "Could not load your profile." });
    return;
  }

  if (!data) {
    response.json(null);
    return;
  }
  const featured = await loadFeaturedBadges(userId);
  if (featured.error) {
    console.error("GET /api/me featured badge query failed", {
      code: featured.error.code,
      message: featured.error.message,
    });
    response.status(500).json({ error: "Could not load your profile." });
    return;
  }
  response.json({ ...data, featured_badges: featured.featuredBadges });
});

profileRouter.get(
  "/profile/public/:username",
  createRateLimiter(30, 60_000),
  async (request, response) => {
    const username = z
      .string()
      .min(3)
      .max(16)
      .regex(/^[A-Za-z0-9_]+$/)
      .safeParse(request.params.username);
    if (!username.success) {
      response.status(404).json({ error: "Player profile not found." });
      return;
    }
    try {
      const { data, error } = await supabaseAdmin
        .from("profiles")
        .select("id, username, domain, level, best_wpm")
        .ilike("username", username.data.replaceAll("_", "\\_"))
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        response.status(404).json({ error: "Player profile not found." });
        return;
      }
      const featured = await loadFeaturedBadges(data.id);
      if (featured.error) throw featured.error;
      response.json(
        publicProfileSchema.parse({
          username: data.username,
          domain: data.domain,
          level: data.level,
          best_wpm: data.best_wpm,
          featured_badges: featured.featuredBadges,
        }),
      );
    } catch {
      response.status(500).json({ error: "Could not load this profile." });
    }
  },
);

profileRouter.post(
  "/profile",
  profileCreateRateLimit,
  async (request, response) => {
    const userId = response.locals.userId as string;
    const result = await createProfileForUser(userId, request.body, {
      async getAuthUser(id) {
        const { data, error } = await supabaseAdmin.auth.admin.getUserById(id);
        return {
          email: data.user?.email ?? null,
          confirmed: Boolean(data.user?.email_confirmed_at),
          error: Boolean(error),
        };
      },
      async getProfile(id) {
        const { data, error } = await supabaseAdmin
          .from("profiles")
          .select(
            "id, username, domain, domain_changed_at, xp, level, best_wpm, role, created_at",
          )
          .eq("id", id)
          .maybeSingle();
        const featured = data ? await loadFeaturedBadges(id) : null;
        return {
          profile:
            data && featured && !featured.error
              ? { ...data, featured_badges: featured.featuredBadges }
              : null,
          error: Boolean(error || featured?.error),
        };
      },
      async createProfile(input) {
        const { data, error } = await supabaseAdmin
          .rpc("create_profile", {
            p_user_id: input.userId,
            p_username: input.username,
            p_domain: input.domain,
            p_email_normalized: input.emailNormalized,
          })
          .maybeSingle();
        const profileData = data as Record<string, unknown> | null;
        return {
          profile: profileData
            ? ({
                ...profileData,
                featured_badges: Array.isArray(profileData.featured_badges)
                  ? profileData.featured_badges.filter(
                      (badgeId): badgeId is string =>
                        typeof badgeId === "string",
                    )
                  : [],
              } as Profile)
            : null,
          errorMessage: error?.message ?? null,
          errorCode: error?.code,
          errorConstraint: error?.message.match(
            /unique constraint "([^"]+)"/,
          )?.[1],
        };
      },
    });
    response.status(result.status).json(result.body);
  },
);

profileRouter.patch("/profile/domain", async (request, response) => {
  const parsed = profileDomainSchema.safeParse(request.body);
  if (!parsed.success) {
    response
      .status(400)
      .json({ error: parsed.error.issues[0]?.message ?? "Invalid domain." });
    return;
  }

  const userId = response.locals.userId as string;
  const { data: currentProfile, error: lookupError } = await supabaseAdmin
    .from("profiles")
    .select("id, domain, domain_changed_at")
    .eq("id", userId)
    .maybeSingle();

  if (lookupError) {
    response.status(500).json({ error: "Could not load your profile." });
    return;
  }
  if (!currentProfile) {
    response
      .status(404)
      .json({ error: "Create your profile before changing domains." });
    return;
  }
  if (currentProfile.domain === parsed.data.domain) {
    response
      .status(400)
      .json({ error: "Choose a different domain to make a change." });
    return;
  }

  const now = new Date();
  const check = checkDomainChange(currentProfile.domain_changed_at, now);
  if (!check.allowed) {
    response.status(429).json({
      error: `You can change your domain once every ${DOMAIN_CHANGE_COOLDOWN_DAYS} days.`,
      nextAllowedAt: check.nextAllowedAt,
    });
    return;
  }

  const update = supabaseAdmin
    .from("profiles")
    .update({
      domain: parsed.data.domain,
      domain_changed_at: now.toISOString(),
    })
    .eq("id", userId);
  const conditionalUpdate = currentProfile.domain_changed_at
    ? update.eq("domain_changed_at", currentProfile.domain_changed_at)
    : update.is("domain_changed_at", null);
  const { data, error } = await conditionalUpdate
    .select(
      "id, username, domain, domain_changed_at, xp, level, best_wpm, role, created_at",
    )
    .maybeSingle();

  if (!error && !data) {
    const { data: latestProfile } = await supabaseAdmin
      .from("profiles")
      .select("domain_changed_at")
      .eq("id", userId)
      .maybeSingle();
    const latestCheck = checkDomainChange(
      latestProfile?.domain_changed_at ?? null,
      new Date(),
    );
    response.status(429).json({
      error: `You can change your domain once every ${DOMAIN_CHANGE_COOLDOWN_DAYS} days.`,
      nextAllowedAt: latestCheck.nextAllowedAt,
    });
    return;
  }
  if (error || !data) {
    if (error) {
      console.error("PATCH /api/profile/domain failed", {
        code: error.code,
        message: error.message,
      });
    }
    response.status(500).json({ error: "Could not update your domain." });
    return;
  }

  const featured = await loadFeaturedBadges(userId);
  if (featured.error) {
    console.error("PATCH /api/profile/domain featured badge query failed", {
      code: featured.error.code,
      message: featured.error.message,
    });
    response.status(500).json({ error: "Could not update your domain." });
    return;
  }

  response.json({
    profile: { ...data, featured_badges: featured.featuredBadges },
    nextAllowedAt: new Date(
      now.getTime() + DOMAIN_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString(),
  });
});

profileRouter.patch(
  "/profile/featured-badges",
  createRateLimiter(12, 60_000),
  async (request, response) => {
    const parsed = featuredBadgeSelectionSchema.safeParse(
      request.body?.badgeIds,
    );
    if (!parsed.success) {
      response.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Choose up to three badges.",
      });
      return;
    }

    const badgeIds = parsed.data;
    const userId = response.locals.userId as string;
    const selectedBadgeIds = badgeIds.filter(Boolean);
    if (selectedBadgeIds.length > 0) {
      const { data, error } = await supabaseAdmin
        .from("user_badges")
        .select("badge_id")
        .eq("user_id", userId)
        .in("badge_id", selectedBadgeIds);
      if (error) {
        response.status(500).json({ error: "Could not verify earned badges." });
        return;
      }
      if (
        !canFeatureBadges(
          selectedBadgeIds,
          (data ?? []).map((row) => row.badge_id),
        )
      ) {
        response.status(400).json({
          error: "Choose only valid badges you have earned.",
        });
        return;
      }
    }

    const { data, error } = await supabaseAdmin
      .from("profiles")
      .update({ featured_badges: badgeIds })
      .eq("id", userId)
      .select("featured_badges")
      .maybeSingle();
    if (error?.code === "42703") {
      console.error("PATCH /api/profile/featured-badges failed", {
        code: error.code,
        message: error.message,
      });
      response.status(503).json({
        error:
          "Featured badge saving is unavailable until the profile database migration is applied.",
      });
      return;
    }
    if (error || !data) {
      if (error) {
        console.error("PATCH /api/profile/featured-badges failed", {
          code: error.code,
          message: error.message,
        });
      }
      response.status(500).json({ error: "Could not save featured badges." });
      return;
    }
    response.json({ featuredBadges: data.featured_badges });
  },
);
