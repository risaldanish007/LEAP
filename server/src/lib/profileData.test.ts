import { describe, expect, it } from "vitest";
import {
  featuredBadgeIdsFrom,
  featuredBadgesFromQuery,
} from "./profileData.js";

describe("profile featured badge data", () => {
  it("treats missing and null featured badge values as an empty list", () => {
    expect(featuredBadgeIdsFrom(undefined)).toEqual([]);
    expect(featuredBadgeIdsFrom(null)).toEqual([]);
  });

  it("keeps badge IDs and ignores malformed array entries", () => {
    expect(featuredBadgeIdsFrom(["badge_speed_20", null, 4])).toEqual([
      "badge_speed_20",
    ]);
  });

  it("uses an empty optional value when the featured badge column is absent", () => {
    expect(
      featuredBadgesFromQuery(
        { code: "42703", message: "column does not exist" },
        undefined,
      ),
    ).toEqual({ featuredBadges: [], migrationMissing: true, error: null });
  });

  it("does not hide unrelated featured badge query failures", () => {
    const error = { code: "08006", message: "database unavailable" };
    expect(featuredBadgesFromQuery(error, null)).toEqual({
      featuredBadges: [],
      migrationMissing: false,
      error,
    });
  });
});
