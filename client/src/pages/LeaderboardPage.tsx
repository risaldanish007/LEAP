import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import {
  DOMAINS,
  type LeaderboardEntry,
  type LeaderboardResponse,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { getLeaderboard } from "../lib/api.js";
import "./LeaderboardPage.css";

export function LeaderboardPage() {
  const { session } = useAuth();
  const [category, setCategory] = useState<
    "overall" | "type-battle" | "cs-quiz" | "math-duel"
  >("overall");
  const [time, setTime] = useState<"all-time" | "12h">("all-time");
  const [now, setNow] = useState(Date.now());
  const requestId = useRef(0);
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBoard = useCallback(async () => {
    if (!session) return;
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await getLeaderboard(session.access_token, category, time);
      if (request === requestId.current) setBoard(result);
    } catch (cause) {
      if (request === requestId.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load leaderboard.",
        );
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [session, category, time]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    if (time !== "12h") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [time]);
  useEffect(() => {
    if (time !== "12h" || !board?.resetsAt) return;
    const id = window.setTimeout(
      () => void loadBoard(),
      Math.max(0, Date.parse(board.resetsAt) - Date.now()),
    );
    return () => window.clearTimeout(id);
  }, [board?.resetsAt, loadBoard, time]);
  const remaining = board?.resetsAt
    ? Math.max(0, Date.parse(board.resetsAt) - now)
    : 0;
  const resetCountdown = [
    Math.floor(remaining / 3600000),
    Math.floor(remaining / 60000) % 60,
    Math.floor(remaining / 1000) % 60,
  ]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
  const statisticHeading =
    category === "overall"
      ? time === "12h"
        ? "XP EARNED"
        : "LEVEL"
      : category === "type-battle"
        ? "BEST WPM"
        : category === "cs-quiz"
          ? "CORRECT ANSWERS"
          : "PPM";

  const me = board?.me ?? null;
  const pinnedPlayer =
    me && me.xp > 0 && !me.inTop && me.rank !== null
      ? { ...me, rank: me.rank }
      : null;

  return (
    <main className="leaderboard-page">
      <div aria-hidden="true" className="leaderboard-background-grid" />
      <div aria-hidden="true" className="leaderboard-background-glow" />
      <div className="leaderboard-layout">
        <div className="leaderboard-topbar">
          <Link className="leaderboard-back-link" to="/">
            <ArrowLeft aria-hidden="true" size={16} />
            Back to Home
          </Link>
          <span aria-label="LEAP" className="leaderboard-wordmark">
            LEAP
          </span>
        </div>

        <header className="leaderboard-heading">
          <div>
            <div className="leaderboard-controls">
              <label
                className="leaderboard-sr-only"
                htmlFor="leaderboard-category"
              >
                Category
              </label>
              <select
                id="leaderboard-category"
                className="leaderboard-select"
                value={category}
                onChange={(event) =>
                  setCategory(event.target.value as typeof category)
                }
              >
                <option value="overall">Overall</option>
                <option value="type-battle">Type Battle</option>
                <option value="cs-quiz">CS Quiz</option>
                <option value="math-duel">Math Duel</option>
              </select>
              <div className="leaderboard-time-toggle" aria-label="Time filter">
                <button
                  type="button"
                  aria-pressed={time === "all-time"}
                  onClick={() => setTime("all-time")}
                >
                  All Time
                </button>
                <button
                  type="button"
                  aria-pressed={time === "12h"}
                  onClick={() => setTime("12h")}
                >
                  12H
                </button>
              </div>
              {time === "12h" && (
                <span className="leaderboard-reset">
                  Resets in {resetCountdown}
                </span>
              )}
            </div>
            <h1>
              {loading ? (
                <span
                  aria-hidden="true"
                  className="leaderboard-skeleton leaderboard-skeleton-title"
                />
              ) : (
                "LEADERBOARD"
              )}
            </h1>
            <p>
              {loading ? (
                <span
                  aria-hidden="true"
                  className="leaderboard-skeleton leaderboard-skeleton-subtitle"
                />
              ) : (
                "Players ranked by total XP."
              )}
            </p>
          </div>
          <button
            className="leaderboard-refresh"
            disabled={loading}
            onClick={() => void loadBoard()}
            type="button"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </header>

        <section
          aria-busy={loading}
          aria-label={`${category} rankings`}
          className="leaderboard-table"
        >
          {!loading && !error && board && board.top.length > 0 && (
            <LeaderboardRows
              entries={board.top}
              category={category}
              statisticHeading={statisticHeading}
              currentUsername={me?.inTop ? me.username : null}
            />
          )}
          {loading && <LeaderboardSkeleton />}
          {!loading && error && (
            <div className="leaderboard-message leaderboard-error" role="alert">
              <p>{error}</p>
              <button
                className="leaderboard-retry"
                onClick={() => void loadBoard()}
                type="button"
              >
                Try again
              </button>
            </div>
          )}
          {!loading && !error && board && board.top.length === 0 && (
            <p className="leaderboard-message">Nobody is ranked yet.</p>
          )}
        </section>

        {!loading && !error && pinnedPlayer && (
          <section
            aria-label="Your leaderboard position"
            className="leaderboard-pinned"
          >
            <p className="leaderboard-pinned-label">
              Your rank: #{pinnedPlayer.rank}
            </p>
            <table
              aria-label="Your leaderboard ranking"
              className="leaderboard-table-grid leaderboard-pinned-table"
            >
              <tbody className="leaderboard-rows">
                <LeaderboardRow entry={pinnedPlayer} highlighted />
              </tbody>
            </table>
          </section>
        )}
        {!loading && !error && me?.xp === 0 && (
          <p className="leaderboard-unranked">Play a match to get ranked.</p>
        )}
      </div>
    </main>
  );
}

function LeaderboardRows({
  entries,
  currentUsername,
  category,
  statisticHeading,
}: {
  entries: LeaderboardEntry[];
  currentUsername: string | null;
  category: string;
  statisticHeading: string;
}) {
  return (
    <table
      aria-label="Leaderboard player rankings"
      className="leaderboard-table-grid"
    >
      <thead>
        <tr className="leaderboard-table-heading">
          <th scope="col">Rank</th>
          <th scope="col">Player</th>
          <th scope="col">{statisticHeading}</th>
          <th scope="col">Domain</th>
          <th className="leaderboard-xp-heading" scope="col">
            XP
          </th>
        </tr>
      </thead>
      <tbody className="leaderboard-rows">
        {entries.map((entry) => (
          <LeaderboardRow
            entry={entry}
            category={category}
            statisticHeading={statisticHeading}
            highlighted={currentUsername === entry.username}
            key={entry.rank}
          />
        ))}
      </tbody>
    </table>
  );
}

function LeaderboardRow({
  entry,
  highlighted,
  category = "overall",
  statisticHeading = "LEVEL",
}: {
  entry: LeaderboardEntry;
  highlighted: boolean;
  category?: string;
  statisticHeading?: string;
}) {
  const domain = DOMAINS.find((item) => item.id === entry.domain);
  const rankTone =
    entry.rank === 1
      ? "is-gold"
      : entry.rank === 2
        ? "is-silver"
        : entry.rank === 3
          ? "is-bronze"
          : "";

  return (
    <tr className={`leaderboard-row${highlighted ? " is-current" : ""}`}>
      <td className={`leaderboard-rank ${rankTone}`}>
        #{String(entry.rank).padStart(2, "0")}
      </td>
      <td className="leaderboard-player">
        <span aria-hidden="true" className="leaderboard-avatar">
          {entry.username.slice(0, 2).toUpperCase()}
        </span>
        <div className="leaderboard-player-details">
          <div className="leaderboard-player-name-line">
            <Link
              className="leaderboard-player-name"
              to={`/profile/${encodeURIComponent(entry.username)}`}
            >
              {entry.username}
            </Link>
            {highlighted && <span className="leaderboard-you">You</span>}
          </div>
          <span className="leaderboard-player-title">{entry.title}</span>
          <span className="leaderboard-mobile-meta">
            {domain?.name ?? entry.domain} · Level {entry.level} ·{" "}
            {entry.xp.toLocaleString()} XP
          </span>
        </div>
      </td>
      <td className="leaderboard-level">
        {category === "overall" && statisticHeading === "LEVEL"
          ? `LVL ${entry.level}`
          : `${entry.stat ?? 0}${statisticHeading === "XP EARNED" ? " XP" : statisticHeading === "BEST WPM" ? " WPM" : statisticHeading === "PPM" ? " PPM" : ""}`}
      </td>
      <td className="leaderboard-domain">{domain?.name ?? entry.domain}</td>
      <td className="leaderboard-xp">{entry.xp.toLocaleString()}</td>
    </tr>
  );
}

function LeaderboardSkeleton() {
  return (
    <div
      aria-label="Loading leaderboard entries"
      className="leaderboard-loading"
      role="status"
    >
      <table aria-hidden="true" className="leaderboard-table-grid">
        <thead>
          <tr className="leaderboard-table-heading">
            <th scope="col">Rank</th>
            <th scope="col">Player</th>
            <th scope="col">Level</th>
            <th scope="col">Domain</th>
            <th className="leaderboard-xp-heading" scope="col">
              XP
            </th>
          </tr>
        </thead>
        <tbody className="leaderboard-rows">
          {Array.from({ length: 8 }, (_, index) => (
            <tr
              className="leaderboard-row leaderboard-skeleton-row"
              key={index}
            >
              <td className="leaderboard-rank">
                <span className="leaderboard-skeleton leaderboard-skeleton-rank" />
              </td>
              <td className="leaderboard-player">
                <span className="leaderboard-skeleton leaderboard-skeleton-avatar" />
                <div className="leaderboard-player-details">
                  <span className="leaderboard-skeleton leaderboard-skeleton-name" />
                  <span className="leaderboard-skeleton leaderboard-skeleton-player-title" />
                </div>
              </td>
              <td className="leaderboard-level">
                <span className="leaderboard-skeleton leaderboard-skeleton-level" />
              </td>
              <td className="leaderboard-domain">
                <span className="leaderboard-skeleton leaderboard-skeleton-domain" />
              </td>
              <td className="leaderboard-xp">
                <span className="leaderboard-skeleton leaderboard-skeleton-xp" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
