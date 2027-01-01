import { describe, expect, it } from "vitest";
import { currentLeaderboardWindow } from "./leaderboardWindows.js";

describe("IST leaderboard windows", () => {
  it.each([
    [
      "2026-12-31T18:29:59.999Z",
      "2026-12-31T06:30:00.000Z",
      "2026-12-31T18:30:00.000Z",
    ],
    [
      "2026-12-31T18:30:00.000Z",
      "2026-12-31T18:30:00.000Z",
      "2027-01-01T06:30:00.000Z",
    ],
    [
      "2027-01-01T06:30:00.000Z",
      "2027-01-01T06:30:00.000Z",
      "2027-01-01T18:30:00.000Z",
    ],
  ])("maps %s to its fixed IST window", (now, start, end) => {
    const window = currentLeaderboardWindow(new Date(now));
    expect(window.startsAt.toISOString()).toBe(start);
    expect(window.endsAt.toISOString()).toBe(end);
  });
});
