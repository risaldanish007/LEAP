import {
  leaderboardResponseSchema,
  titleForLevel,
  type LeaderboardEntry,
  type LeaderboardResponse,
} from "@leap/shared";

export interface LeaderboardProfile {
  id: string;
  username: string;
  domain: (typeof import("@leap/shared").DOMAINS)[number]["id"];
  xp: number;
  level: number;
  created_at: string;
}

function compareLeaderboardProfiles(
  left: LeaderboardProfile,
  right: LeaderboardProfile,
): number {
  const createdAtDifference =
    Date.parse(left.created_at) - Date.parse(right.created_at);
  return (
    right.xp - left.xp || createdAtDifference || left.id.localeCompare(right.id)
  );
}

function calculateLeaderboardRank(
  profile: LeaderboardProfile,
  playersAhead: number,
): number | null {
  return profile.xp > 0 ? playersAhead + 1 : null;
}

function toEntry(profile: LeaderboardProfile, rank: number): LeaderboardEntry {
  return {
    rank,
    username: profile.username,
    domain: profile.domain,
    level: profile.level,
    title: titleForLevel(profile.level),
    xp: profile.xp,
  };
}

export function createLeaderboardResponse(
  topProfiles: LeaderboardProfile[],
  meProfile: LeaderboardProfile | null,
  playersAhead: number,
): LeaderboardResponse {
  const sortedTop = topProfiles
    .filter((profile) => profile.xp > 0)
    .sort(compareLeaderboardProfiles)
    .slice(0, 50);
  const top = sortedTop.map((profile, index) => toEntry(profile, index + 1));

  const response: LeaderboardResponse = {
    top,
    category: "overall",
    timeFilter: "all-time",
    resetsAt: null,
    me: meProfile
      ? {
          ...toEntry(
            meProfile,
            calculateLeaderboardRank(meProfile, playersAhead) ?? 1,
          ),
          rank: calculateLeaderboardRank(meProfile, playersAhead),
          inTop:
            meProfile.xp > 0 &&
            sortedTop.some((profile) => profile.id === meProfile.id),
        }
      : null,
  };

  return leaderboardResponseSchema.parse(response);
}
