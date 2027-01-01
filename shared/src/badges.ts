export type BadgeMode = "type-battle" | "cs-quiz" | "math-duel" | "code-battle";
export type BadgeGroup =
  | "typing-speed"
  | "typing-wins"
  | "quiz-wins"
  | "math-wins"
  | "code-problems"
  | "code-difficulty";
export type BadgeRequirement =
  "best_wpm" | "wins" | "solves" | "solves_by_difficulty";
export interface BadgeDefinition {
  id: string;
  name: string;
  group: BadgeGroup;
  mode: BadgeMode;
  requirementType: BadgeRequirement;
  threshold: number;
  requirementText: string;
}

const build = (
  ids: string[],
  names: string[],
  group: BadgeGroup,
  mode: BadgeMode,
  requirementType: BadgeRequirement,
  thresholds: number[],
  unit: string,
): BadgeDefinition[] =>
  ids.map((id, i) => ({
    id,
    name: names[i]!,
    group,
    mode,
    requirementType,
    threshold: thresholds[i]!,
    requirementText: `${thresholds[i]} ${unit}`,
  }));
export const BADGES: BadgeDefinition[] = [
  ...build(
    [
      "badge_speed_20",
      "badge_speed_30",
      "badge_speed_40",
      "badge_speed_50",
      "badge_speed_70",
      "badge_speed_100",
    ],
    [
      "Warm Up",
      "Quick Fingers",
      "Speedster",
      "Speed Demon",
      "Lightning",
      "Sonic Typist",
    ],
    "typing-speed",
    "type-battle",
    "best_wpm",
    [20, 30, 40, 50, 70, 100],
    "WPM",
  ),
  ...build(
    [
      "badge_victory_01",
      "badge_victory_05",
      "badge_victory_10",
      "badge_victory_25",
      "badge_victory_50",
      "badge_victory_100",
    ],
    [
      "First Victory",
      "Challenger",
      "Contender",
      "Champion",
      "Dominator",
      "Legend",
    ],
    "typing-wins",
    "type-battle",
    "wins",
    [1, 5, 10, 25, 50, 100],
    "wins",
  ),
  ...build(
    [
      "badge_quiz_wins_01",
      "badge_quiz_wins_05",
      "badge_quiz_wins_10",
      "badge_quiz_wins_25",
      "badge_quiz_wins_50",
      "badge_quiz_wins_100",
    ],
    [
      "Curious Mind",
      "Knowledge Seeker",
      "Sharp Thinker",
      "Wise Scholar",
      "Mastermind",
      "Grand Sage",
    ],
    "quiz-wins",
    "cs-quiz",
    "wins",
    [1, 5, 10, 25, 50, 100],
    "wins",
  ),
  ...build(
    [
      "badge_math_wins_01",
      "badge_math_wins_05",
      "badge_math_wins_10",
      "badge_math_wins_25",
      "badge_math_wins_50",
      "badge_math_wins_100",
    ],
    [
      "Number Rookie",
      "Quick Mind",
      "Calculator Pro",
      "Equation Master",
      "Quantum Thinker",
      "Absolute Legend",
    ],
    "math-wins",
    "math-duel",
    "wins",
    [1, 5, 10, 25, 50, 100],
    "wins",
  ),
  ...build(
    [
      "badge_leetcode_problems_01",
      "badge_leetcode_problems_05",
      "badge_leetcode_problems_10",
      "badge_leetcode_problems_25",
      "badge_leetcode_problems_50",
      "badge_leetcode_problems_100",
    ],
    [
      "First Commit",
      "Bug Hunter",
      "Logic Builder",
      "Algorithmist",
      "Data Architect",
      "Code Legend",
    ],
    "code-problems",
    "code-battle",
    "solves",
    [1, 5, 10, 25, 50, 100],
    "solves",
  ),
  ...build(
    [
      "badge_leetcode_easy_10",
      "badge_leetcode_easy_50",
      "badge_leetcode_medium_10",
      "badge_leetcode_medium_50",
      "badge_leetcode_hard_05",
      "badge_leetcode_hard_25",
    ],
    [
      "Easy Starter",
      "Easy Master",
      "Medium Solver",
      "Medium Master",
      "Hard Challenger",
      "Hard Master",
    ],
    "code-difficulty",
    "code-battle",
    "solves_by_difficulty",
    [10, 50, 10, 50, 5, 25],
    "solves",
  ),
];
export const AWARDABLE_BADGE_MODES = [
  "type-battle",
  "cs-quiz",
  "math-duel",
] as const;
export interface BadgeStats {
  bestWpm: number;
  winsByMode: {
    "type-battle": number;
    "cs-quiz": number;
    "math-duel"?: number;
  };
}
export function evaluateBadges(
  stats: BadgeStats,
  alreadyEarned: readonly string[],
): string[] {
  const earned = new Set(alreadyEarned);
  return BADGES.filter(
    (badge) =>
      AWARDABLE_BADGE_MODES.includes(
        badge.mode as (typeof AWARDABLE_BADGE_MODES)[number],
      ) &&
      !earned.has(badge.id) &&
      (badge.requirementType === "best_wpm"
        ? stats.bestWpm >= badge.threshold
        : (stats.winsByMode[badge.mode as keyof BadgeStats["winsByMode"]] ??
            0) >= badge.threshold),
  ).map((badge) => badge.id);
}
