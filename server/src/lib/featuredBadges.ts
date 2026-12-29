import { z } from "zod";
import { BADGES } from "@leap/shared";

export const featuredBadgeSelectionSchema = z
  .array(z.string().max(64))
  .max(3)
  .refine((ids) => {
    const selectedIds = ids.filter(Boolean);
    return new Set(selectedIds).size === selectedIds.length;
  }, "Choose each badge once.");

export function canFeatureBadges(
  badgeIds: readonly string[],
  earnedIds: readonly string[],
): boolean {
  const knownIds = new Set(BADGES.map((badge) => badge.id));
  const earned = new Set(earnedIds);
  return badgeIds
    .filter(Boolean)
    .every((badgeId) => knownIds.has(badgeId) && earned.has(badgeId));
}
