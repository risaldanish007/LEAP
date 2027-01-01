import {
  BADGES,
  GAME_MODES,
  titleForLevel,
  type GameEnd,
  type GameMode,
} from "@leap/shared";

export function Results({
  code,
  mode,
  gameEnd,
  userId,
  onBackToLobby,
  actionError,
  pending,
}: {
  code: string;
  mode: GameMode;
  gameEnd: GameEnd;
  userId: string;
  onBackToLobby: () => void;
  actionError: string;
  pending: boolean;
}) {
  const savedResults = gameEnd.xpSaved ? gameEnd.results : [];
  return (
    <main className="arena-page arena-results-page mx-auto min-h-screen max-w-3xl px-5 pb-12 pt-24 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
        {GAME_MODES.find((item) => item.id === mode)?.name} - Room {code}
      </p>
      <h1 className="mt-2 text-4xl font-bold text-white">Results</h1>
      {!gameEnd.xpSaved && (
        <p className="mt-5 rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
          XP could not be saved for this match
        </p>
      )}
      <ol className="arena-results-list mt-8 divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900/80 px-5">
        {gameEnd.results.map((result) => {
          const saved = savedResults.find(
            (player) => player.userId === result.userId,
          );
          return (
            <li
              className={`arena-result-row flex flex-wrap items-center justify-between gap-3 py-4 ${result.placement === 1 ? "arena-result-row--winner" : ""}`}
              key={result.userId}
            >
              <span className="flex min-w-0 items-center gap-3 font-semibold text-white">
                <span aria-hidden="true" className="arena-result-rank">
                  {String(result.placement).padStart(2, "0")}
                </span>
                <span className="truncate">{result.username}</span>
                {result.placement === 1 && (
                  <span className="arena-winner-tag">Winner</span>
                )}
                {result.left ? " - Left" : ""}
                {result.forfeited ? " - Forfeited" : ""}
              </span>
              <span className="text-sm text-slate-300">
                {mode !== "type-battle"
                  ? `${result.score} points`
                  : `${result.score} chars - ${result.wpm ?? 0} WPM`}
              </span>
              {result.mathStats && (
                <p className="w-full text-sm text-slate-300">
                  {result.mathStats.problemsSolved} solved /{" "}
                  {result.mathStats.incorrectAnswers} incorrect /{" "}
                  {result.mathStats.accuracy}% accuracy / Best streak{" "}
                  {result.mathStats.bestStreak}
                </p>
              )}
              {saved && (
                <div className="w-full text-sm text-emerald-200">
                  {result.userId === userId && saved.newBadges.length > 0 && (
                    <section className="my-3 grid gap-3 sm:grid-cols-2">
                      <h2 className="arena-feedback--success col-span-full text-lg font-bold text-amber-200">
                        New badge unlocked!
                      </h2>
                      {saved.newBadges.map((id) => {
                        const badge = BADGES.find((item) => item.id === id);
                        return badge ? (
                          <article
                            className="flex items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-950/30 p-3"
                            key={id}
                          >
                            <img
                              src={`/LEAP_ASSETS/badges/${id}.png`}
                              alt={`${badge.name} badge`}
                              width="72"
                              height="72"
                              loading="lazy"
                              className="h-[72px] w-[72px] object-contain"
                            />
                            <span className="font-semibold text-white">
                              {badge.name}
                            </span>
                          </article>
                        ) : null;
                      })}
                    </section>
                  )}
                  +{saved.xpAwarded} XP
                  {result.userId === userId && (
                    <div className="mt-1 text-slate-300">
                      Total: {saved.totalXp.toLocaleString()} XP - Level{" "}
                      {saved.levelAfter} - {titleForLevel(saved.levelAfter)}
                      {saved.levelAfter > saved.levelBefore && (
                        <p className="arena-feedback--success mt-2 font-bold text-amber-200">
                          Level up!
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button
        className="arena-primary-button mt-7 rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-200"
        onClick={onBackToLobby}
        disabled={pending}
        type="button"
      >
        {pending ? "Returning..." : "Back to lobby"}
      </button>
      {actionError && (
        <p
          role="alert"
          className="arena-feedback--error mt-3 text-sm text-rose-200"
        >
          {actionError}
        </p>
      )}
    </main>
  );
}
