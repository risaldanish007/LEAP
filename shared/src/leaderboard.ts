import { z } from "zod";
import { domainIdSchema } from "./domains.js";

export const leaderboardEntrySchema = z
  .object({
    rank: z.number().int().min(1),
    username: z.string(),
    domain: domainIdSchema,
    level: z.number().int().min(1),
    title: z.string(),
    xp: z.number().int().min(0),
    stat: z.number().nullable().optional(),
  })
  .strict();

export const myLeaderboardEntrySchema = leaderboardEntrySchema
  .omit({ rank: true })
  .extend({
    rank: z.number().int().min(1).nullable(),
    inTop: z.boolean(),
  })
  .strict();

export const leaderboardResponseSchema = z
  .object({
    top: z.array(leaderboardEntrySchema).max(50),
    me: myLeaderboardEntrySchema.nullable(),
    category: z
      .enum(["overall", "type-battle", "cs-quiz", "math-duel"])
      .default("overall"),
    timeFilter: z.enum(["all-time", "12h"]).default("all-time"),
    resetsAt: z.string().datetime({ offset: true }).nullable().default(null),
  })
  .strict();

export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;
export type MyLeaderboardEntry = z.infer<typeof myLeaderboardEntrySchema>;
export type LeaderboardResponse = z.infer<typeof leaderboardResponseSchema>;
