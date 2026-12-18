import { describe, expect, it } from "vitest";
import {
  calculateXp,
  levelFromXp,
  MAX_LEVEL_SEARCH,
  titleForLevel,
  xpForLevel,
} from "./progression.js";

describe("calculateXp", () => {
  it("awards the configured placement bonuses", () => {
    const values = [1, 2, 3, 4].map((placement) =>
      calculateXp({ placement, roomSize: 6, durationSeconds: 30 }),
    );
    expect(values.map((value) => value.xpWithBonus)).toEqual([98, 70, 49, 28]);
  });

  it("uses the 1v1 winner bonus and gives no placement bonus to the loser", () => {
    expect(
      calculateXp({ placement: 1, roomSize: 2, durationSeconds: 30 }),
    ).toEqual({ xpWithBonus: 60, xpWithoutBonus: 20 });
    expect(
      calculateXp({ placement: 2, roomSize: 2, durationSeconds: 30 }),
    ).toEqual({ xpWithBonus: 20, xpWithoutBonus: 20 });
  });

  it("applies duration and room size multipliers and rounds only once", () => {
    const durations = [30, 60, 120] as const;
    expect(
      durations.map(
        (durationSeconds) =>
          calculateXp({ placement: 4, roomSize: 2, durationSeconds })
            .xpWithBonus,
      ),
    ).toEqual([20, 24, 30]);
    const sizes = [2, 4, 6] as const;
    expect(
      sizes.map(
        (roomSize) =>
          calculateXp({ placement: 4, roomSize, durationSeconds: 30 })
            .xpWithBonus,
      ),
    ).toEqual([20, 24, 28]);
    expect(
      calculateXp({ placement: 2, roomSize: 6, durationSeconds: 60 }),
    ).toEqual({ xpWithBonus: 84, xpWithoutBonus: 34 });
  });

  it("uses a 1.0 duration multiplier when a mode has no duration", () => {
    expect(
      calculateXp({ placement: 1, roomSize: 2, durationSeconds: null }),
    ).toEqual({
      xpWithBonus: 60,
      xpWithoutBonus: 20,
    });
  });

  it("awards flat XP for forfeits and default wins", () => {
    expect(
      calculateXp({
        placement: 1,
        roomSize: 6,
        durationSeconds: 120,
        forfeited: true,
      }),
    ).toEqual({ xpWithBonus: 20, xpWithoutBonus: 20 });
    expect(
      calculateXp({
        placement: 1,
        roomSize: 2,
        durationSeconds: 120,
        defaultWin: true,
      }),
    ).toEqual({ xpWithBonus: 20, xpWithoutBonus: 20 });
  });

  it("scores the remaining players normally when multiple players forfeit", () => {
    const survivorWinner = calculateXp({
      placement: 1,
      roomSize: 6,
      durationSeconds: 30,
    });
    const survivorSecond = calculateXp({
      placement: 2,
      roomSize: 6,
      durationSeconds: 30,
    });
    const firstForfeit = calculateXp({
      placement: 5,
      roomSize: 6,
      durationSeconds: 30,
      forfeited: true,
    });
    const secondForfeit = calculateXp({
      placement: 6,
      roomSize: 6,
      durationSeconds: 30,
      forfeited: true,
    });
    expect([survivorWinner.xpWithBonus, survivorSecond.xpWithBonus]).toEqual([
      98, 70,
    ]);
    expect([firstForfeit.xpWithBonus, secondForfeit.xpWithBonus]).toEqual([
      20, 20,
    ]);
  });
});

describe("levels and titles", () => {
  const thresholds = [
    30, 170, 468, 960, 1677, 2645, 3889, 5431, 7290, 9487, 12039, 14965, 18280,
    22001, 26143, 30720, 35747, 41238,
  ];

  it("uses the documented thresholds for levels 2 through 20", () => {
    expect(thresholds.map((_, index) => xpForLevel(index + 2))).toEqual(
      thresholds,
    );
    expect(xpForLevel(20)).toBe(47207);
    for (let level = 2; level <= 20; level += 1) {
      expect(levelFromXp(xpForLevel(level) - 1)).toBe(level - 1);
      expect(levelFromXp(xpForLevel(level))).toBe(level);
    }
  });

  it("caps the level search safely for very high XP", () => {
    const level = levelFromXp(10_000_000);
    expect(level).toBeGreaterThan(1);
    expect(level).toBeLessThanOrEqual(MAX_LEVEL_SEARCH);
    expect(xpForLevel(level)).toBeLessThanOrEqual(10_000_000);
    expect(xpForLevel(level + 1)).toBeGreaterThan(10_000_000);
  });

  it.each([
    [1, "Rookie"],
    [4, "Rookie"],
    [5, "Challenger"],
    [9, "Challenger"],
    [10, "Veteran"],
    [14, "Veteran"],
    [15, "Legend"],
  ])("returns title %s at level %i", (level, title) => {
    expect(titleForLevel(level as number)).toBe(title);
  });
});
