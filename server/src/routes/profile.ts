import { Router } from "express";
import {
  DOMAIN_CHANGE_COOLDOWN_DAYS,
  profileCreateSchema,
  profileDomainSchema,
} from "@leap/shared";
import { requireAuth } from "../lib/auth.js";
import { checkDomainChange } from "../lib/domainChange.js";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";
import {
  handleLeaderboardRequest,
  leaderboardRateLimit,
} from "./leaderboard.js";

export const profileRouter = Router();

profileRouter.use(requireAuth);

profileRouter.get("/leaderboard", leaderboardRateLimit, (request, response) => {
  void handleLeaderboardRequest(request, response);
});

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

profileRouter.post("/profile", async (request, response) => {
  const parsed = profileCreateSchema.safeParse(request.body);
  if (!parsed.success) {
    response
      .status(400)
      .json({ error: parsed.error.issues[0]?.message ?? "Invalid profile." });
    return;
  }

  const userId = response.locals.userId as string;
  const { data: currentProfile, error: lookupError } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (lookupError) {
    response.status(500).json({ error: "Could not check your profile." });
    return;
  }
  if (currentProfile) {
    response
      .status(409)
      .json({ error: "Your profile has already been created." });
    return;
  }

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .insert({
      id: userId,
      username: parsed.data.username,
      domain: parsed.data.domain,
    })
    .select(
      "id, username, domain, domain_changed_at, xp, level, best_wpm, role, created_at",
    )
    .single();

  if (error?.code === "23505") {
    response
      .status(409)
      .json({ error: "That username is already taken. Choose another one." });
    return;
  }
  if (error || !data) {
    response.status(500).json({ error: "Could not create your profile." });
    return;
  }

  response.status(201).json(data);
});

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
