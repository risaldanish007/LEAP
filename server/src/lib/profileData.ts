export function featuredBadgeIdsFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (badgeId): badgeId is string => typeof badgeId === "string",
  );
}

export function featuredBadgesFromQuery(
  error: { code: string; message: string } | null,
  value: unknown,
): {
  featuredBadges: string[];
  migrationMissing: boolean;
  error: { code: string; message: string } | null;
} {
  if (error?.code === "42703") {
    return { featuredBadges: [], migrationMissing: true, error: null };
  }
  return {
    featuredBadges: error ? [] : featuredBadgeIdsFrom(value),
    migrationMissing: false,
    error,
  };
}
