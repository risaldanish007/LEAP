import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { Profile } from "@leap/shared";
import {
  createProfileForUser,
  type ProfileCreationDependencies,
} from "./createProfile.js";

const profile: Profile = {
  id: "11111111-1111-4111-8111-111111111111",
  username: "Danish",
  domain: "mern",
  domain_changed_at: null,
  xp: 0,
  level: 1,
  best_wpm: 0,
  featured_badges: [],
  role: "player",
  created_at: "2026-01-01T00:00:00Z",
};
function deps(
  overrides: Partial<ProfileCreationDependencies> = {},
): ProfileCreationDependencies {
  return {
    getAuthUser: async () => ({
      email: "danish@example.com",
      confirmed: true,
      error: false,
    }),
    getProfile: async () => ({ profile: null, error: false }),
    createProfile: async () => ({ profile, errorMessage: null }),
    ...overrides,
  };
}
const input = { username: "Danish", domain: "mern" };

describe("profile creation API service", () => {
  it("[UO-01] returns 401 without identity and blocks an unverified user", async () => {
    expect((await createProfileForUser(null, input, deps())).status).toBe(401);
    const result = await createProfileForUser(
      profile.id,
      input,
      deps({
        getAuthUser: async () => ({
          email: "danish@example.com",
          confirmed: false,
          error: false,
        }),
      }),
    );
    expect(result).toEqual({
      status: 403,
      body: {
        code: "EMAIL_NOT_VERIFIED",
        error: "Verify your email before creating a profile.",
      },
    });
  });
  it("[UO-02] creates a profile with the normalized account email", async () => {
    let received = "";
    const result = await createProfileForUser(
      profile.id,
      input,
      deps({
        getAuthUser: async () => ({
          email: " DANISH@Example.com ",
          confirmed: true,
          error: false,
        }),
        createProfile: async (value) => {
          received = value.emailNormalized;
          return { profile, errorMessage: null };
        },
      }),
    );
    expect(received).toBe("danish@example.com");
    expect(result).toEqual({ status: 201, body: profile });
  });
  it("[UO-03] maps a case-insensitive username conflict to a clear 409", async () => {
    const result = await createProfileForUser(
      profile.id,
      input,
      deps({
        createProfile: async () => ({
          profile: null,
          errorMessage: "USERNAME_TAKEN",
        }),
      }),
    );
    expect(result).toEqual({
      status: 409,
      body: {
        code: "USERNAME_TAKEN",
        error: "This username is already taken. Please choose another.",
      },
    });
  });
  it("maps PostgreSQL username unique violations by code and constraint", async () => {
    const result = await createProfileForUser(
      profile.id,
      input,
      deps({
        createProfile: async () => ({
          profile: null,
          errorMessage:
            'duplicate key value violates unique constraint "profiles_username_key"',
          errorCode: "23505",
          errorConstraint: "profiles_username_key",
        }),
      }),
    );
    expect(result).toEqual({
      status: 409,
      body: {
        code: "USERNAME_TAKEN",
        error: "This username is already taken. Please choose another.",
      },
    });
  });
  it("does not treat unrelated unique violations as username conflicts", async () => {
    const result = await createProfileForUser(
      profile.id,
      input,
      deps({
        createProfile: async () => ({
          profile: null,
          errorMessage: "duplicate key",
          errorCode: "23505",
          errorConstraint: "account_emails_email_normalized_key",
        }),
      }),
    );
    expect(result.status).toBe(500);
  });
  it("keeps concurrent duplicate submissions guarded by the database unique index", async () => {
    let usernameClaimed = false;
    const createProfile = async () => {
      // Models the atomic unique-index decision made by PostgreSQL for racers.
      if (usernameClaimed)
        return {
          profile: null,
          errorMessage: "duplicate key",
          errorCode: "23505",
          errorConstraint: "profiles_username_lower_uidx",
        };
      usernameClaimed = true;
      return { profile, errorMessage: null };
    };
    const results = await Promise.all([
      createProfileForUser(profile.id, input, deps({ createProfile })),
      createProfileForUser(
        "22222222-2222-4222-8222-222222222222",
        input,
        deps({ createProfile }),
      ),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(usernameClaimed).toBe(true);
  });
  it("[UO-04] blocks reserved names before calling the database", async () => {
    let writes = 0;
    const result = await createProfileForUser(
      profile.id,
      { username: "ADMIN", domain: "mern" },
      deps({
        createProfile: async () => {
          writes++;
          return { profile, errorMessage: null };
        },
      }),
    );
    expect(result.status).toBe(400);
    expect(writes).toBe(0);
  });
  it("[UO-05] blocks profane usernames before calling the database", async () => {
    let writes = 0;
    const result = await createProfileForUser(
      profile.id,
      { username: "shithead", domain: "mern" },
      deps({
        createProfile: async () => {
          writes++;
          return { profile, errorMessage: null };
        },
      }),
    );
    expect(result.status).toBe(400);
    expect(writes).toBe(0);
  });
  it("[UO-06] rejects a domain outside the shared nine domain IDs", async () => {
    const result = await createProfileForUser(
      profile.id,
      { username: "Danish", domain: "other" },
      deps(),
    );
    expect(result.status).toBe(400);
  });
  it("[UO-07] returns the existing profile unchanged on a repeat request", async () => {
    let creates = 0;
    const result = await createProfileForUser(
      profile.id,
      { username: "ignored", domain: "mern" },
      deps({
        getProfile: async () => ({ profile, error: false }),
        createProfile: async () => {
          creates++;
          return { profile: null, errorMessage: null };
        },
      }),
    );
    expect(result).toEqual({ status: 200, body: profile });
    expect(creates).toBe(0);
  });
  it("[UO-08] rejects Gmail aliases with EMAIL_ALREADY_REGISTERED", async () => {
    const result = await createProfileForUser(
      profile.id,
      input,
      deps({
        getAuthUser: async () => ({
          email: "d.a.n.i.s.h+game@gmail.com",
          confirmed: true,
          error: false,
        }),
        createProfile: async () => ({
          profile: null,
          errorMessage: "EMAIL_ALREADY_REGISTERED",
        }),
      }),
    );
    expect(result).toEqual({
      status: 409,
      body: {
        code: "EMAIL_ALREADY_REGISTERED",
        error: "This Gmail address is already used by another account.",
      },
    });
  });
  it("[UO-10] rejects usernames with spaces, symbols, or invalid length", async () => {
    for (const username of ["has space", "bad-name", "ab", "12345678901234567"])
      expect(
        (
          await createProfileForUser(
            profile.id,
            { username, domain: "mern" },
            deps(),
          )
        ).status,
      ).toBe(400);
  });
  it("[UO-11] returns a friendly database failure without a partial success", async () => {
    const result = await createProfileForUser(
      profile.id,
      input,
      deps({
        createProfile: async () => {
          throw new Error("database secret details");
        },
      }),
    );
    expect(result).toEqual({
      status: 500,
      body: { error: "Could not create your profile. Please try again." },
    });
    expect(JSON.stringify(result)).not.toContain("database secret");
  });
  it("[UA-05] keeps private emails behind RLS with no client policies", () => {
    const sql = readFileSync(
      new URL(
        "../../../supabase/migrations/004_auth_accounts.sql",
        import.meta.url,
      ),
      "utf8",
    );
    expect(sql).toContain(
      "alter table public.account_emails enable row level security",
    );
    expect(sql).toContain(
      "revoke all on public.account_emails from public, anon, authenticated",
    );
    expect(sql).not.toMatch(/create policy[^;]*account_emails/i);
  });
});
