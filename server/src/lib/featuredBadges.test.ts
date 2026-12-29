import { describe, expect, it } from "vitest";
import {
  canFeatureBadges,
  featuredBadgeSelectionSchema,
} from "./featuredBadges.js";

describe("featured badge selection", () => {
  it("accepts up to three unique badge IDs", () => {
    expect(
      featuredBadgeSelectionSchema.safeParse([
        "badge_speed_20",
        "badge_victory_01",
        "badge_quiz_wins_01",
      ]).success,
    ).toBe(true);
    expect(featuredBadgeSelectionSchema.safeParse([]).success).toBe(true);
    expect(
      featuredBadgeSelectionSchema.safeParse(["", "badge_speed_20", ""])
        .success,
    ).toBe(true);
  });

  it("rejects duplicates and more than three selections", () => {
    expect(
      featuredBadgeSelectionSchema.safeParse([
        "badge_speed_20",
        "badge_speed_20",
      ]).success,
    ).toBe(false);
    expect(
      featuredBadgeSelectionSchema.safeParse([
        "badge_speed_20",
        "badge_victory_01",
        "badge_quiz_wins_01",
        "badge_speed_30",
      ]).success,
    ).toBe(false);
  });

  it("allows only known badges that are in the player's earned set", () => {
    expect(canFeatureBadges(["badge_speed_20"], ["badge_speed_20"])).toBe(true);
    expect(
      canFeatureBadges(["", "badge_speed_20", ""], ["badge_speed_20"]),
    ).toBe(true);
    expect(canFeatureBadges(["badge_speed_20"], [])).toBe(false);
    expect(canFeatureBadges(["not-a-badge"], ["not-a-badge"])).toBe(false);
  });
});
