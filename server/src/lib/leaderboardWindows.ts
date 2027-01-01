export interface LeaderboardWindow {
  startsAt: Date;
  endsAt: Date;
}

const IST_OFFSET_MINUTES = 330;
const HALF_DAY_MS = 12 * 60 * 60 * 1000;

export function currentLeaderboardWindow(now: Date): LeaderboardWindow {
  const istWallTime = now.getTime() + IST_OFFSET_MINUTES * 60_000;
  const istMidnight = new Date(istWallTime);
  istMidnight.setUTCHours(0, 0, 0, 0);
  const elapsedSinceMidnight = istWallTime - istMidnight.getTime();
  const startWallTime =
    istMidnight.getTime() +
    Math.floor(elapsedSinceMidnight / HALF_DAY_MS) * HALF_DAY_MS;
  const startsAt = new Date(startWallTime - IST_OFFSET_MINUTES * 60_000);
  return { startsAt, endsAt: new Date(startsAt.getTime() + HALF_DAY_MS) };
}
