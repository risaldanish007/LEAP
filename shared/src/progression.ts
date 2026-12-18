import { z } from "zod";

export const PARTICIPATION_XP = 20;
export const PLACEMENT_BONUS = { 1: 50, 2: 30, 3: 15 } as const;
export const ONE_V_ONE_WINNER_BONUS = 40;
export const DURATION_MULTIPLIER = { 30: 1.0, 60: 1.2, 120: 1.5 } as const;
export const SIZE_MULTIPLIER = { 2: 1.0, 4: 1.2, 6: 1.4 } as const;
export const DAILY_PLACEMENT_BONUS_LIMIT = 10;
export const FLAT_XP = 20;
export const LEVEL_BASE_XP = 30;
export const LEVEL_EXPONENT = 2.5;
export const MAX_LEVEL_SEARCH = 1000;

const calculateXpInputSchema = z.object({
  placement: z.number().int().min(1),
  roomSize: z.union([z.literal(2), z.literal(4), z.literal(6)]),
  durationSeconds: z
    .union([z.literal(30), z.literal(60), z.literal(120)])
    .nullable(),
  forfeited: z.boolean().default(false),
  defaultWin: z.boolean().default(false),
});

export type CalculateXpInput = z.input<typeof calculateXpInputSchema>;
export interface CalculatedXp {
  xpWithBonus: number;
  xpWithoutBonus: number;
}

export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.round(LEVEL_BASE_XP * (level - 1) ** LEVEL_EXPONENT);
}

export function levelFromXp(xp: number): number {
  let level = 1;
  for (let candidate = 2; candidate <= MAX_LEVEL_SEARCH; candidate += 1) {
    if (xp < xpForLevel(candidate)) return level;
    level = candidate;
  }
  return level;
}

export function titleForLevel(level: number): string {
  if (level >= 15) return "Legend";
  if (level >= 10) return "Veteran";
  if (level >= 5) return "Challenger";
  return "Rookie";
}

export function calculateXp(input: CalculateXpInput): CalculatedXp {
  const parsed = calculateXpInputSchema.parse(input);
  if (parsed.forfeited || parsed.defaultWin) {
    return { xpWithBonus: FLAT_XP, xpWithoutBonus: FLAT_XP };
  }

  const placementBonus =
    parsed.roomSize === 2
      ? parsed.placement === 1
        ? ONE_V_ONE_WINNER_BONUS
        : 0
      : (PLACEMENT_BONUS[parsed.placement as keyof typeof PLACEMENT_BONUS] ??
        0);
  const durationMultiplier =
    parsed.durationSeconds === null
      ? 1
      : DURATION_MULTIPLIER[parsed.durationSeconds];
  const sizeMultiplier = SIZE_MULTIPLIER[parsed.roomSize];

  return {
    xpWithBonus: Math.round(
      (PARTICIPATION_XP + placementBonus) * durationMultiplier * sizeMultiplier,
    ),
    xpWithoutBonus: Math.round(
      PARTICIPATION_XP * durationMultiplier * sizeMultiplier,
    ),
  };
}
