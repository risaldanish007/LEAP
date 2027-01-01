import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { AWARDABLE_BADGE_MODES, BADGES, evaluateBadges } from "./badges.js";

const stats = (bestWpm: number, typeWins: number, quizWins = 0) => ({
  bestWpm,
  winsByMode: { "type-battle": typeWins, "cs-quiz": quizWins },
});

describe("badge evaluation", () => {
  it.each([1, 5, 10, 25, 50, 100])(
    "awards Math Duel win badges at %i wins, once",
    (wins) => {
      const badge = BADGES.find(
        (item) => item.mode === "math-duel" && item.threshold === wins,
      )!;
      const mathStats = (count: number) => ({
        ...stats(0, 0),
        winsByMode: { ...stats(0, 0).winsByMode, "math-duel": count },
      });
      expect(evaluateBadges(mathStats(wins - 1), [])).not.toContain(badge.id);
      expect(evaluateBadges(mathStats(wins), [])).toContain(badge.id);
      expect(evaluateBadges(mathStats(wins), [badge.id])).not.toContain(
        badge.id,
      );
      expect(
        evaluateBadges(mathStats(wins), []).every((id) =>
          id.startsWith("badge_math_"),
        ),
      ).toBe(true);
    },
  );
  it("[B-01] does not award the 20 WPM badge below its threshold", () =>
    expect(evaluateBadges(stats(19, 0), [])).not.toContain("badge_speed_20"));
  it("[B-02] awards the 20 WPM badge at its threshold", () =>
    expect(evaluateBadges(stats(20, 0), [])).toContain("badge_speed_20"));
  it("[B-03] does not award the five-win badge below its threshold", () =>
    expect(evaluateBadges(stats(0, 4), [])).not.toContain("badge_victory_05"));
  it("[B-04] awards the five-win badge at its threshold", () =>
    expect(evaluateBadges(stats(0, 5), [])).toContain("badge_victory_05"));
  it("[B-05] does not return badges already earned", () =>
    expect(
      evaluateBadges(stats(100, 100), ["badge_speed_20", "badge_victory_01"]),
    ).not.toEqual(
      expect.arrayContaining(["badge_speed_20", "badge_victory_01"]),
    ));
  it("[B-06] never awards badges for modes that are not awardable", () =>
    expect(
      BADGES.filter(
        (badge) =>
          !AWARDABLE_BADGE_MODES.includes(
            badge.mode as "type-battle" | "cs-quiz",
          ),
      ).some((badge) =>
        evaluateBadges(stats(100, 100, 100), []).includes(badge.id),
      ),
    ).toBe(false));
  it("[B-07] awards every crossed threshold at once", () =>
    expect(evaluateBadges(stats(100, 100), []).length).toBe(12));
  it("[B-08] matches the docs and every image on disk", () => {
    const docs = readFileSync(resolve(process.cwd(), "docs/BADGES.md"), "utf8");
    const documented = docs
      .split(/\r?\n/)
      .map((line) => line.split("|").map((cell) => cell.trim()))
      .filter(
        (cells) =>
          cells.length === 5 &&
          cells[3]?.startsWith("`") &&
          cells[3]?.endsWith("`"),
      )
      .map((cells) => ({ name: cells[1]!, id: cells[3]!.slice(1, -1) }));
    expect(BADGES).toHaveLength(36);
    expect(new Set(BADGES.map((badge) => badge.id)).size).toBe(36);
    expect(
      BADGES.map(({ id, name }) => ({ id, name })).sort((a, b) =>
        a.id.localeCompare(b.id),
      ),
    ).toEqual(documented.sort((a, b) => a.id.localeCompare(b.id)));
    for (const badge of BADGES)
      expect(
        existsSync(
          resolve(
            process.cwd(),
            "client/public/LEAP_ASSETS/badges",
            `${badge.id}.png`,
          ),
        ),
      ).toBe(true);
    expect(
      BADGES.find((badge) => badge.id === "badge_leetcode_hard_05")?.threshold,
    ).toBe(5);
    expect(
      BADGES.find((badge) => badge.id === "badge_leetcode_hard_25")?.threshold,
    ).toBe(25);
  });
});
