import { MAX_LEVEL_SEARCH, xpForLevel } from "@leap/shared";

export function XpProgress({ xp, level }: { xp: number; level: number }) {
  if (level >= MAX_LEVEL_SEARCH) {
    return (
      <section
        aria-label="XP progress"
        className="mt-5 rounded-2xl border border-slate-800 bg-slate-900 p-5"
      >
        <h2 className="font-semibold text-white">Maximum level reached</h2>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full w-full rounded-full bg-cyan-300" />
        </div>
        <p className="mt-2 text-xs text-slate-500">{xp.toLocaleString()} XP</p>
      </section>
    );
  }
  const currentLevelXp = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  const levelSpan = nextLevelXp - currentLevelXp;
  const earnedThisLevel = Math.max(0, xp - currentLevelXp);
  const percent =
    levelSpan > 0 ? Math.min(100, (earnedThisLevel / levelSpan) * 100) : 100;

  return (
    <section
      aria-label="XP progress to next level"
      className="mt-5 rounded-2xl border border-slate-800 bg-slate-900 p-5"
    >
      <div className="flex items-center justify-between gap-3 text-sm">
        <h2 className="font-semibold text-white">Level {level} progress</h2>
        <p className="text-slate-400">
          {xp.toLocaleString()} / {nextLevelXp.toLocaleString()} XP
        </p>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-cyan-300 transition-[width]"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {Math.max(0, nextLevelXp - xp).toLocaleString()} XP to level {level + 1}
      </p>
    </section>
  );
}
