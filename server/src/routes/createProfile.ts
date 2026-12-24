import {
  profileCreateSchema,
  normalizeEmailForUniqueness,
  type DomainId,
} from "@leap/shared";
import type { Profile } from "@leap/shared";

export interface ProfileCreationDependencies {
  getAuthUser(
    userId: string,
  ): Promise<{ email: string | null; confirmed: boolean; error: boolean }>;
  getProfile(
    userId: string,
  ): Promise<{ profile: Profile | null; error: boolean }>;
  createProfile(input: {
    userId: string;
    username: string;
    domain: DomainId;
    emailNormalized: string;
  }): Promise<{
    profile: Profile | null;
    errorMessage: string | null;
    errorCode?: string;
    errorConstraint?: string;
  }>;
}

export interface ProfileCreationResult {
  status: number;
  body: Profile | { error: string; code?: string };
}

export async function createProfileForUser(
  userId: string | null,
  body: unknown,
  dependencies: ProfileCreationDependencies,
): Promise<ProfileCreationResult> {
  const parsed = profileCreateSchema.safeParse(body);
  if (!parsed.success)
    return {
      status: 400,
      body: { error: parsed.error.issues[0]?.message ?? "Invalid profile." },
    };
  if (!userId) return { status: 401, body: { error: "Sign in to continue." } };
  try {
    const authUser = await dependencies.getAuthUser(userId);
    if (authUser.error)
      return {
        status: 503,
        body: { error: "Could not verify your account. Try again." },
      };
    if (!authUser.confirmed || !authUser.email)
      return {
        status: 403,
        body: {
          code: "EMAIL_NOT_VERIFIED",
          error: "Verify your email before creating a profile.",
        },
      };
    const existing = await dependencies.getProfile(userId);
    if (existing.error)
      return { status: 500, body: { error: "Could not check your profile." } };
    if (existing.profile) return { status: 200, body: existing.profile };
    const created = await dependencies.createProfile({
      userId,
      username: parsed.data.username,
      domain: parsed.data.domain,
      emailNormalized: normalizeEmailForUniqueness(authUser.email),
    });
    const isUsernameUniqueViolation =
      created.errorCode === "23505" &&
      (created.errorConstraint === "profiles_username_key" ||
        created.errorConstraint === "profiles_username_lower_uidx");
    if (created.errorMessage === "USERNAME_TAKEN" || isUsernameUniqueViolation)
      return {
        status: 409,
        body: {
          code: "USERNAME_TAKEN",
          error: "This username is already taken. Please choose another.",
        },
      };
    if (created.errorMessage === "EMAIL_ALREADY_REGISTERED")
      return {
        status: 409,
        body: {
          code: "EMAIL_ALREADY_REGISTERED",
          error: "This Gmail address is already used by another account.",
        },
      };
    if (created.errorMessage || !created.profile)
      return {
        status: 500,
        body: { error: "Could not create your profile. Please try again." },
      };
    return { status: 201, body: created.profile };
  } catch {
    return {
      status: 500,
      body: { error: "Could not create your profile. Please try again." },
    };
  }
}
