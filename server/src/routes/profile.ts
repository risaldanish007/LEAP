import { Router } from "express";
import {
  DOMAIN_CHANGE_COOLDOWN_DAYS,
  profileDomainSchema,
  type Profile,
} from "@leap/shared";
import { requireAuth } from "../lib/auth.js";
import { checkDomainChange } from "../lib/domainChange.js";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";
import { createRateLimiter } from "../lib/rateLimit.js";
import { createProfileForUser } from "./createProfile.js";
import {
  handleLeaderboardRequest,
  leaderboardRateLimit,
} from "./leaderboard.js";

export const profileRouter = Router();

profileRouter.use(requireAuth);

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
    response.status(500).json({ error: "Could not load your profile." });
    return;
  }

  response.json(data);
});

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
        return { profile: data, error: Boolean(error) };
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
        return {
          profile: data as Profile | null,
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
    response.status(500).json({ error: "Could not update your domain." });
    return;
  }

  response.json({
    profile: data,
    nextAllowedAt: new Date(
      now.getTime() + DOMAIN_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString(),
  });
});
