import { z } from "zod";
import { domainIdSchema, type DomainId } from "./domains.js";
import { reservedUsernameSchema } from "./auth.js";

export * from "./constants.js";
export * from "./domains.js";
export * from "./events.js";
export * from "./leaderboard.js";
export * from "./progression.js";
export * from "./badges.js";

export function createGreeting(name: string): string {
  return `Hello from LEAP ${name}`;
}

const blockedUsernameTerms = ["fuck", "shit", "bitch", "asshole", "cunt"];

export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters.")
  .max(16, "Username must be at most 16 characters.")
  .regex(/^[A-Za-z0-9_]+$/, "Use only letters, numbers, and underscores.")
  .refine(
    (username) =>
      !blockedUsernameTerms.some((term) =>
        username.toLowerCase().includes(term),
      ),
    "Username contains inappropriate language.",
  )
  .pipe(reservedUsernameSchema);

export * from "./auth.js";

export const profileCreateSchema = z.object({
  username: usernameSchema,
  domain: domainIdSchema,
});

export const profileDomainSchema = z.object({ domain: domainIdSchema });

export const DOMAIN_CHANGE_COOLDOWN_DAYS = 30;

export interface Profile {
  id: string;
  username: string;
  domain: DomainId;
  domain_changed_at: string | null;
  xp: number;
  level: number;
  best_wpm: number;
  featured_badges: string[];
  role: string;
  created_at: string;
}
