import { Trophy, RotateCcw, LogOut } from "lucide-react";
import "./RoomOutcome.css";
import { useState } from "react";
import { ChangeGame } from "../components/ChangeGame.js";
import { useSocket } from "../socket/SocketProvider.js";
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
  const { room, leaveRoom } = useSocket();
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const isHost = room?.hostId === userId;
  const mine = savedResults.find((player) => player.userId === userId);
  return (
    <main className="room-outcome">
      <div className="match-report">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <h1>Results</h1>
          <p className="outcome-label pb-1">
            <span className="text-[#bef264]">
              {GAME_MODES.find((item) => item.id === mode)?.name}
            </span>{" "}
            · Room {code}
          </p>
        </header>
        {!gameEnd.xpSaved && (
          <p role="status" className="mt-4 text-sm text-[#fcd98a]">
            XP could not be saved for this match
          </p>
        )}
        <ol className="match-rankings">
          {gameEnd.results.map((result) => {
            const saved = savedResults.find(
              (player) => player.userId === result.userId,
            );
            const winner = result.placement === 1 && !result.forfeited;
            return (
              <li
                key={result.userId}
                className={winner ? "is-winner" : undefined}
              >
                <span className="match-rank">
                  {winner ? (
                    <>
                      <Trophy aria-hidden="true" size={24} />
                      <span className="sr-only">First place</span>
                    </>
                  ) : (
                    String(result.placement).padStart(2, "0")
                  )}
                </span>
                <div className="match-player">
                  {winner && <span className="outcome-label">Winner</span>}
                  <div className="flex flex-wrap items-center gap-x-2">
                    <strong className="wrap-anywhere">{result.username}</strong>
                    {result.userId === userId && (
                      <span className="outcome-label">You</span>
                    )}
                    {(result.left || result.forfeited) && (
                      <span className="text-xs text-zinc-400">
                        {result.left ? " - Left" : ""}
                        {result.forfeited ? " - Forfeited" : ""}
                      </span>
                    )}
                  </div>
                </div>
                <div className="match-score">
                  {mode === "type-battle" ? (
                    <>
                      <strong>{result.wpm ?? 0} WPM</strong>
                      <span>{result.score} chars</span>
                    </>
                  ) : (
                    <strong>{result.score} points</strong>
                  )}
                </div>
                {saved && (
                  <strong className="match-xp">+{saved.xpAwarded} XP</strong>
                )}
                {result.mathStats && (
                  <p className="match-math">
                    {result.mathStats.problemsSolved} solved ·{" "}
                    {result.mathStats.incorrectAnswers} incorrect ·{" "}
                    {result.mathStats.accuracy}% accuracy · Best streak{" "}
                    {result.mathStats.bestStreak}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        {mine && (
          <section aria-label="Your progress" className="match-progress">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {mine.levelAfter > mine.levelBefore && (
                <strong className="text-[#bef264]">Level up!</strong>
              )}
              <strong>Level {mine.levelAfter}</strong>
              <span className="text-zinc-400">
                {titleForLevel(mine.levelAfter)}
              </span>
              <span className="sm:ml-auto text-zinc-300">
                Total: {mine.totalXp.toLocaleString()} XP
              </span>
            </div>
            {mine.newBadges.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                <h2 className="outcome-label text-[#bef264]!">
                  New badge unlocked!
                </h2>
                {mine.newBadges.map((id) => {
                  const badge = BADGES.find((item) => item.id === id);
                  return badge ? (
                    <article
                      key={id}
                      className="flex items-center gap-2 text-sm font-semibold"
                    >
                      <img
                        src={`/LEAP_ASSETS/badges/${id}.png`}
                        alt={`${badge.name} badge`}
                        width="44"
                        height="44"
                        className="object-contain"
                      />
                      {badge.name}
                    </article>
                  ) : null;
                })}
              </div>
            )}
          </section>
        )}
        <div className="match-actions">
          <button
            className="outcome-action is-primary"
            onClick={onBackToLobby}
            disabled={pending || leaving}
            type="button"
          >
            <RotateCcw size={16} aria-hidden="true" />
            {pending ? "Returning..." : isHost ? "Rematch" : "Back to lobby"}
          </button>
          {isHost && room && (
            <ChangeGame room={room} disabled={pending || leaving} />
          )}
          <button
            type="button"
            className="outcome-action match-leave"
            disabled={pending || leaving}
            onClick={() => {
              setLeaving(true);
              setLeaveError("");
              void leaveRoom()
                .catch((error: unknown) =>
                  setLeaveError(
                    error instanceof Error
                      ? error.message
                      : "Could not leave the room.",
                  ),
                )
                .finally(() => setLeaving(false));
            }}
          >
            <LogOut size={16} aria-hidden="true" />
            {leaving ? "Leaving…" : "Leave Room"}
          </button>
        </div>
        {(actionError || leaveError) && (
          <p role="alert" className="mt-3 text-sm text-[#fca5a5]">
            {leaveError || actionError}
          </p>
        )}
      </div>
    </main>
  );
}
