import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  DOMAINS,
  type LeaderboardEntry,
  type LeaderboardResponse,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { getLeaderboard } from "../lib/api.js";

export function LeaderboardPage() {
  const { session } = useAuth();
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBoard = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      setBoard(await getLeaderboard(session.access_token));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load leaderboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const me = board?.me ?? null;
  const pinnedPlayer =
    me && me.xp > 0 && !me.inTop && me.rank !== null
      ? { ...me, rank: me.rank }
      : null;

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 pb-12 pt-28 sm:px-10 sm:pt-32">
      <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5 shadow-2xl shadow-black/25 backdrop-blur-xl sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
              Global leaderboard
            </p>
            <h1 className="mt-3 text-3xl font-bold text-white sm:text-4xl">
              Top players
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Players ranked by total XP.
            </p>
          </div>
          <button
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-wait disabled:opacity-60"
            disabled={loading}
            onClick={() => void loadBoard()}
            type="button"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {loading && (
          <p
            aria-live="polite"
            className="mt-8 rounded-2xl border border-white/10 bg-slate-950/50 p-6 text-slate-300"
          >
            Loading leaderboard...
          </p>
        )}
        {!loading && error && (
          <div
            className="mt-8 rounded-2xl border border-rose-300/20 bg-rose-400/5 p-6"
            role="alert"
          >
            <p className="text-rose-200">{error}</p>
            <button
              className="mt-3 text-sm font-semibold text-cyan-300 hover:text-cyan-200"
              onClick={() => void loadBoard()}
              type="button"
            >
              Try again
            </button>
          </div>
        )}
        {!loading && !error && board && board.top.length === 0 && (
          <p className="mt-8 rounded-2xl border border-white/10 bg-slate-950/50 p-6 text-slate-300">
            Nobody is ranked yet.
          </p>
        )}
        {!loading && !error && board && board.top.length > 0 && (
          <div className="mt-8 overflow-hidden rounded-2xl border border-white/10">
            <div className="hidden grid-cols-[4rem_minmax(8rem,1fr)_minmax(8rem,1fr)_5rem_7rem] gap-4 bg-white/5 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 sm:grid">
              <span>Rank</span>
              <span>Player</span>
              <span>Domain</span>
              <span>Level</span>
              <span className="text-right">XP</span>
            </div>
            <ol className="divide-y divide-white/10">
              {board.top.map((entry) => (
                <LeaderboardRow
                  entry={entry}
                  highlighted={
                    me?.inTop === true && me.username === entry.username
                  }
                  key={entry.rank}
                />
              ))}
            </ol>
          </div>
        )}

        {!loading && !error && pinnedPlayer && (
          <section
            aria-label="Your leaderboard position"
            className="mt-5 rounded-2xl border border-cyan-300/25 bg-cyan-300/5 p-4 sm:p-5"
          >
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-cyan-200">
              Your rank: #{pinnedPlayer.rank}
            </p>
            <LeaderboardRow entry={pinnedPlayer} highlighted />
          </section>
        )}
        {!loading && !error && me?.xp === 0 && (
          <p className="mt-5 rounded-2xl border border-cyan-300/20 bg-cyan-300/5 p-4 text-sm font-medium text-cyan-100">
            Play a match to get ranked.
          </p>
        )}

        <Link
          className="mt-7 inline-flex text-sm font-semibold text-cyan-300 hover:text-cyan-200"
          to="/"
        >
          &lt;- Back home
        </Link>
      </div>
    </main>
  );
}

function LeaderboardRow({
  entry,
  highlighted,
}: {
  entry: LeaderboardEntry;
  highlighted: boolean;
}) {
  const domain = DOMAINS.find((item) => item.id === entry.domain);
  const medal =
    entry.rank === 1
      ? "border-amber-300/40 bg-amber-300/10 text-amber-200"
      : entry.rank === 2
        ? "border-slate-300/40 bg-slate-300/10 text-slate-100"
        : entry.rank === 3
          ? "border-orange-400/40 bg-orange-400/10 text-orange-200"
          : "border-white/10 bg-slate-950/40 text-slate-300";

  return (
    <li
      className={`grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-4 sm:grid-cols-[4rem_minmax(8rem,1fr)_minmax(8rem,1fr)_5rem_7rem] sm:gap-4 sm:px-5 ${highlighted ? "bg-cyan-300/10" : "bg-slate-950/25"}`}
    >
      <span
        className={`flex size-10 items-center justify-center rounded-xl border text-sm font-bold ${medal}`}
      >
        #{entry.rank}
      </span>
      <div className="min-w-0">
        <Link
          className="block truncate font-semibold text-white transition-colors hover:text-slate-300"
          to={`/profile/${encodeURIComponent(entry.username)}`}
        >
          {entry.username}
        </Link>
        <p className="text-xs text-slate-400">{entry.title}</p>
        <p className="mt-1 text-xs text-slate-400 sm:hidden">
          {domain?.name ?? entry.domain} | Level {entry.level} |{" "}
          {entry.xp.toLocaleString()} XP
        </p>
      </div>
      <span className="hidden truncate text-sm text-slate-300 sm:block">
        {domain?.name ?? entry.domain}
      </span>
      <span className="hidden text-sm text-slate-300 sm:block">
        {entry.level}
      </span>
      <span className="hidden text-right text-sm font-semibold text-white sm:block">
        {entry.xp.toLocaleString()}
      </span>
    </li>
  );
}
