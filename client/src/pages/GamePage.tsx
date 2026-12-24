import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  QUIZ_ROUND_SECONDS,
  QUIZ_TARGET_SCORE,
  roomJoinSchema,
  SOCKET_EVENTS,
  type GameEnd,
} from "@leap/shared";
import { BADGES } from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { LeaderBar } from "../components/LeaderBar.js";
import { titleForLevel } from "@leap/shared";

export function GamePage() {
  const { room } = useSocket();
  return room?.mode === "cs-quiz" ? <CsQuizView /> : <TypeBattleView />;
}

function CsQuizView() {
  const { code: rawCode = "" } = useParams();
  const { session } = useAuth();
  const {
    socket,
    room,
    connected,
    socketError,
    connectionError,
    gameEnd,
    gameQuestion,
    gameAnswerResult,
    gameRound,
    gameScores,
    countdown,
    clearGameEnd,
    acceptRoomSnapshot,
  } = useSocket();
  const [now, setNow] = useState(Date.now());
  const [answer, setAnswer] = useState("");
  const [clockOffset, setClockOffset] = useState(0);
  const [actionError, setActionError] = useState("");
  const [joiningError, setJoiningError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [rematching, setRematching] = useState(false);
  const attemptedJoinCode = useRef<string | null>(null);
  const roomCode = roomJoinSchema.safeParse({ code: rawCode }).success
    ? roomJoinSchema.parse({ code: rawCode }).code
    : "";
  const activeRoom = room?.code === roomCode ? room : null;

  useEffect(() => {
    attemptedJoinCode.current = null;
    setJoiningError("");
  }, [roomCode]);

  useEffect(() => {
    if (connected || (!leaving && !rematching)) return;
    setLeaving(false);
    setRematching(false);
    setActionError("Connection lost. Please try that room action again.");
  }, [connected, leaving, rematching]);

  function leaveMatch() {
    if (!socket || !activeRoom || leaving) return;
    setActionError("");
    setLeaving(true);
    socket.emit(SOCKET_EVENTS.roomLeave, {}, (result) => {
      setLeaving(false);
      if (!result.ok) setActionError(result.message);
    });
  }

  useEffect(() => {
    if (!connected || !socket || !roomCode || activeRoom) return;
    if (attemptedJoinCode.current === roomCode) return;
    attemptedJoinCode.current = roomCode;
    socket.emit(SOCKET_EVENTS.roomJoin, { code: roomCode }, (result) => {
      if (!result.ok) {
        setJoiningError(result.message);
        return;
      }
      acceptRoomSnapshot(result.snapshot);
    });
  }, [connected, socket, roomCode, activeRoom, acceptRoomSnapshot]);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 50);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    if (gameQuestion) setClockOffset(gameQuestion.serverNow - Date.now());
    else if (countdown) setClockOffset(countdown.serverNow - Date.now());
  }, [gameQuestion, countdown]);
  const serverNow = now + clockOffset;
  const startsIn = countdown ? Math.max(0, countdown.startsAt - serverNow) : 0;
  const remainingMs = gameQuestion
    ? Math.max(0, gameQuestion.endsAt - serverNow)
    : 0;
  const lockoutMs = gameAnswerResult
    ? Math.max(0, gameAnswerResult.lockedUntil - serverNow)
    : 0;
  const lockoutSeconds = Math.ceil(lockoutMs / 1000);
  const scores = (gameScores?.players ?? gameRound?.scores ?? []).filter(
    (score) =>
      activeRoom?.players.some((player) => player.userId === score.userId),
  );

  if (!roomCode || socketError?.code === "ROOM_NOT_FOUND")
    return (
      <GameMessage
        title="Room ended"
        message="This match is no longer active."
      />
    );
  if (!activeRoom)
    return (
      <GameMessage
        title="Rejoining match"
        message={joiningError || connectionError || "Connecting to the room..."}
      />
    );
  if (
    gameEnd &&
    activeRoom.status !== "countdown" &&
    activeRoom.status !== "playing"
  )
    return (
      <Results
        code={activeRoom.code}
        mode={activeRoom.mode}
        gameEnd={gameEnd}
        userId={session?.user.id ?? ""}
        onBackToLobby={() => {
          if (!socket || rematching) return;
          setActionError("");
          setRematching(true);
          socket.emit(SOCKET_EVENTS.roomRematch, {}, (result) => {
            setRematching(false);
            if (!result.ok) {
              setActionError(result.message);
              return;
            }
            acceptRoomSnapshot(result.snapshot);
            clearGameEnd();
          });
        }}
        actionError={actionError}
        pending={rematching}
      />
    );
  if (activeRoom.status === "results")
    return (
      <GameMessage
        title="Returning to lobby"
        message="This page was refreshed after the match ended."
      />
    );
  if (activeRoom.status === "lobby") return null;

  function submitAnswer() {
    if (
      !socket ||
      !answer.trim() ||
      lockoutMs > 0 ||
      gameRound ||
      activeRoom?.status !== "playing"
    )
      return;
    socket.emit(SOCKET_EVENTS.gameAnswer, { text: answer.slice(0, 100) });
    setAnswer("");
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 pb-14 pt-20 sm:px-10 sm:pt-28">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
            CS Quiz - Room {activeRoom.code}
          </p>
          <h1 className="mt-2 text-3xl font-bold text-white">
            {gameQuestion
              ? `Question ${gameQuestion.questionNumber}`
              : "Get ready"}
          </h1>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-lg font-bold tabular-nums text-white">
          {gameQuestion
            ? `${Math.ceil(remainingMs / 1000)}s`
            : startsIn > 0
              ? Math.ceil(startsIn / 1000)
              : "Syncing"}
        </div>
      </div>
      <section className="mt-7 space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        {scores.map((playerScore) => {
          const player = activeRoom.players.find(
            (item) => item.userId === playerScore.userId,
          );
          const isMe = playerScore.userId === session?.user.id;
          return (
            <div
              key={playerScore.userId}
              className={isMe ? "rounded-xl bg-cyan-950/40 p-2" : "p-2"}
            >
              <div className="mb-1 flex justify-between text-sm">
                <span className="text-white">
                  {player?.username ?? "Player"}
                  {isMe ? " (you)" : ""}
                </span>
                <span className="text-slate-300">
                  {playerScore.points} / {QUIZ_TARGET_SCORE}
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${isMe ? "bg-cyan-300" : "bg-violet-400"}`}
                  style={{
                    width: `${Math.min(100, (playerScore.points / QUIZ_TARGET_SCORE) * 100)}%`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </section>
      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 sm:p-7">
        {gameQuestion ? (
          <>
            <div className="mb-5 flex items-center gap-3">
              <span className="rounded-full bg-violet-400/15 px-3 py-1 text-sm font-semibold capitalize text-violet-200">
                {gameQuestion.difficulty}
              </span>
              <span className="text-sm text-slate-400">
                {gameQuestion.points}{" "}
                {gameQuestion.points === 1 ? "point" : "points"}
              </span>
            </div>
            <p className="text-2xl font-semibold leading-relaxed text-white">
              {gameQuestion.text}
            </p>
            <div className="mt-6 h-2 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-cyan-300 transition-[width]"
                style={{
                  width: `${Math.max(0, Math.min(100, (remainingMs / (QUIZ_ROUND_SECONDS * 1000)) * 100))}%`,
                }}
              />
            </div>
            {gameRound ? (
              <div
                aria-live="polite"
                className="mt-6 rounded-xl border border-cyan-500/30 bg-cyan-950/40 p-4 text-white"
              >
                {gameRound.winnerId
                  ? `${activeRoom.players.find((player) => player.userId === gameRound.winnerId)?.username ?? "A player"} got it`
                  : "Time's up"}
                . The answer was <strong>{gameRound.answer}</strong>.
              </div>
            ) : (
              <form
                className="mt-6 flex gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitAnswer();
                }}
              >
                <input
                  autoFocus
                  maxLength={100}
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  disabled={lockoutMs > 0 || !gameQuestion || remainingMs === 0}
                  placeholder="Type your answer"
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-cyan-300 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={
                    lockoutMs > 0 || !answer.trim() || remainingMs === 0
                  }
                  className="rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 disabled:opacity-50"
                >
                  Submit
                </button>
              </form>
            )}
            {lockoutMs > 0 && (
              <p aria-live="polite" className="mt-3 text-sm text-rose-200">
                Wrong answer, locked for {lockoutSeconds} seconds.
              </p>
            )}
          </>
        ) : (
          <p className="text-slate-400">Waiting for the first question...</p>
        )}
      </section>
      <button
        className="mt-6 inline-block text-sm font-medium text-slate-400 hover:text-white"
        onClick={leaveMatch}
        disabled={leaving}
        type="button"
      >
        {leaving ? "Leaving..." : "Leave match"}
      </button>
      {actionError && (
        <p role="alert" className="mt-3 text-sm text-rose-200">
          {actionError}
        </p>
      )}
    </main>
  );
}

function TypeBattleView() {
  const { code: rawCode = "" } = useParams();
  const { session } = useAuth();
  const {
    socket,
    room,
    connected,
    socketError,
    connectionError,
    gameText,
    countdown,
    gameProgress,
    gameEnd,
    clearGameEnd,
    acceptRoomSnapshot,
  } = useSocket();
  const [now, setNow] = useState(Date.now());
  const [typed, setTyped] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [actionError, setActionError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [rematching, setRematching] = useState(false);
  const attemptedJoinCode = useRef<string | null>(null);
  const lastSentAt = useRef(0);
  const pendingProgress = useRef<number | null>(null);
  const roomCode = roomJoinSchema.safeParse({ code: rawCode }).success
    ? roomJoinSchema.parse({ code: rawCode }).code
    : "";
  const activeRoom = room?.code === roomCode ? room : null;

  useEffect(() => {
    attemptedJoinCode.current = null;
    setActionError("");
  }, [roomCode]);

  useEffect(() => {
    if (connected || (!leaving && !rematching)) return;
    setLeaving(false);
    setRematching(false);
    setActionError("Connection lost. Please try that room action again.");
  }, [connected, leaving, rematching]);

  function leaveMatch() {
    if (!socket || !activeRoom || leaving) return;
    setActionError("");
    setLeaving(true);
    socket.emit(SOCKET_EVENTS.roomLeave, {}, (result) => {
      setLeaving(false);
      if (!result.ok) setActionError(result.message);
    });
  }

  useEffect(() => {
    if (!connected || !socket || !roomCode || activeRoom) return;
    if (attemptedJoinCode.current === roomCode) return;
    attemptedJoinCode.current = roomCode;
    socket.emit(SOCKET_EVENTS.roomJoin, { code: roomCode }, (result) => {
      if (!result.ok) setActionError(result.message);
      else acceptRoomSnapshot(result.snapshot);
    });
  }, [connected, socket, roomCode, activeRoom, acceptRoomSnapshot]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 50);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (countdown) setClockOffset(countdown.serverNow - Date.now());
  }, [countdown]);

  useEffect(() => {
    if (gameProgress && session?.user.id) {
      setTyped((value) =>
        Math.max(
          value,
          gameProgress.players.find(
            (player) => player.userId === session.user.id,
          )?.correctChars ?? 0,
        ),
      );
    }
  }, [gameProgress, session?.user.id]);

  useEffect(() => {
    if (pendingProgress.current === null) return;
    const delay = Math.max(0, 150 - (Date.now() - lastSentAt.current));
    const timeout = window.setTimeout(() => {
      if (!socket || pendingProgress.current === null) return;
      socket.emit(SOCKET_EVENTS.gameProgress, {
        correctChars: pendingProgress.current,
      });
      pendingProgress.current = null;
      lastSentAt.current = Date.now();
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [typed, socket]);

  const serverNow = now + clockOffset;
  const startsIn = countdown
    ? Math.max(0, countdown.startsAt - serverNow)
    : null;
  const remainingMs =
    countdown && activeRoom
      ? Math.max(
          0,
          countdown.startsAt +
            (activeRoom.timerSeconds ?? 60) * 1000 -
            serverNow,
        )
      : null;
  const stream = gameText?.text ?? "";
  const visibleProgress = (gameProgress?.players ?? []).filter((player) =>
    activeRoom?.players.some(
      (roomPlayer) => roomPlayer.userId === player.userId,
    ),
  );
  const leader = visibleProgress.reduce(
    (best, player) => Math.max(best, player.correctChars),
    0,
  );

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key.length !== 1 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !activeRoom ||
      activeRoom.status !== "playing"
    )
      return;
    event.preventDefault();
    const expected = stream[typed];
    if (!expected) return;
    if (event.key === expected) {
      const next = typed + 1;
      setTyped(next);
      pendingProgress.current = next;
      setWrong(false);
    } else {
      setWrong(true);
      window.setTimeout(() => setWrong(false), 160);
    }
  }

  if (!roomCode || socketError?.code === "ROOM_NOT_FOUND") {
    return (
      <GameMessage
        title="Room ended"
        message="This match is no longer active."
      />
    );
  }
  if (!activeRoom)
    return (
      <GameMessage
        title="Rejoining match"
        message={connectionError ?? "Connecting to the room..."}
      />
    );
  if (
    gameEnd &&
    activeRoom.status !== "countdown" &&
    activeRoom.status !== "playing"
  ) {
    return (
      <Results
        code={activeRoom.code}
        mode={activeRoom.mode}
        gameEnd={gameEnd}
        userId={session?.user.id ?? ""}
        onBackToLobby={() => {
          if (!socket || rematching) return;
          setActionError("");
          setRematching(true);
          socket.emit(SOCKET_EVENTS.roomRematch, {}, (result) => {
            setRematching(false);
            if (!result.ok) {
              setActionError(result.message);
              return;
            }
            acceptRoomSnapshot(result.snapshot);
            clearGameEnd();
          });
        }}
        actionError={actionError}
        pending={rematching}
      />
    );
  }
  if (activeRoom.status === "results") {
    return (
      <GameMessage
        title="Returning to lobby"
        message="This page was refreshed after the match ended."
      />
    );
  }
  if (activeRoom.status === "lobby") {
    return null;
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 pb-14 pt-20 sm:px-10 sm:pt-28">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
            Type Battle - Room {activeRoom.code}
          </p>
          <h1 className="mt-2 text-3xl font-bold text-white">
            {activeRoom.status === "countdown"
              ? "Get ready"
              : "Type the stream"}
          </h1>
        </div>
        <div
          aria-live="polite"
          className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-lg font-bold tabular-nums text-white"
        >
          {startsIn !== null && startsIn > 0
            ? `${Math.ceil(startsIn / 1000)}`
            : remainingMs !== null
              ? formatTime(remainingMs)
              : "Syncing"}
        </div>
      </div>

      <section
        aria-label="Live player progress"
        className="mt-7 space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-5"
      >
        {(
          gameProgress?.players ??
          activeRoom.players.map((player) => ({
            userId: player.userId,
            correctChars: 0,
            wpm: 0,
          }))
        )
          .filter((player) =>
            activeRoom.players.some(
              (member) => member.userId === player.userId,
            ),
          )
          .map((player) => {
            const profile = activeRoom.players.find(
              (item) => item.userId === player.userId,
            );
            const width =
              leader > 0
                ? Math.max(
                    player.correctChars === 0 ? 2 : 8,
                    Math.round((player.correctChars / leader) * 100),
                  )
                : 8;
            const isMe = player.userId === session?.user.id;
            const isLeader = gameProgress?.leaderId === player.userId;
            return (
              <LeaderBar
                key={player.userId}
                username={profile?.username ?? "Player"}
                wpm={player.wpm}
                correctChars={player.correctChars}
                relativePercent={width}
                isMe={isMe}
                isLeader={isLeader}
                connected={profile?.connected ?? false}
              />
            );
          })}
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 sm:p-7">
        <p className="mb-4 text-sm text-slate-400">
          Type the highlighted stream. Wrong keys do not advance your progress.
        </p>
        <div
          className="min-h-40 select-none rounded-xl bg-slate-950 p-5 font-mono text-lg leading-9 sm:text-xl"
          onKeyDown={onKeyDown}
          tabIndex={0}
          aria-label="Typing area. Focus here and type the displayed text."
        >
          {stream ? (
            <span>
              {stream.split("").map((character, index) => (
                <span
                  className={
                    index < typed
                      ? "text-cyan-300"
                      : index === typed
                        ? wrong
                          ? "rounded bg-rose-500/30 text-rose-200"
                          : "rounded bg-white text-slate-950"
                        : "text-slate-400"
                  }
                  key={`${index}-${character}`}
                >
                  {character}
                </span>
              ))}
            </span>
          ) : (
            <span className="text-slate-500">
              Waiting for the word stream...
            </span>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Click the text area to focus it.
        </p>
      </section>
      <button
        className="mt-6 inline-block text-sm font-medium text-slate-400 hover:text-white"
        onClick={leaveMatch}
        disabled={leaving}
        type="button"
      >
        {leaving ? "Leaving..." : "Leave match"}
      </button>
      {actionError && (
        <p role="alert" className="mt-3 text-sm text-rose-200">
          {actionError}
        </p>
      )}
    </main>
  );
}

function Results({
  code,
  mode,
  gameEnd,
  userId,
  onBackToLobby,
  actionError,
  pending,
}: {
  code: string;
  mode: "type-battle" | "cs-quiz";
  gameEnd: GameEnd;
  userId: string;
  onBackToLobby: () => void;
  actionError: string;
  pending: boolean;
}) {
  const savedResults = gameEnd.xpSaved ? gameEnd.results : [];
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 pb-12 pt-24 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
        {mode === "cs-quiz" ? "CS Quiz" : "Type Battle"} - Room {code}
      </p>
      <h1 className="mt-2 text-4xl font-bold text-white">Results</h1>
      {!gameEnd.xpSaved && (
        <p className="mt-5 rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
          XP could not be saved for this match
        </p>
      )}
      <ol className="mt-8 divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900/80 px-5">
        {gameEnd.results.map((result) => {
          const saved = savedResults.find(
            (player) => player.userId === result.userId,
          );
          return (
            <li
              className="flex flex-wrap items-center justify-between gap-3 py-4"
              key={result.userId}
            >
              <span className="font-semibold text-white">
                #{result.placement} {result.username}
                {result.left ? " - Left" : ""}
                {result.forfeited ? " - Forfeited" : ""}
              </span>
              <span className="text-sm text-slate-300">
                {mode === "cs-quiz"
                  ? `${result.score} points`
                  : `${result.score} chars - ${result.wpm ?? 0} WPM`}
              </span>
              {saved && (
                <div className="w-full text-sm text-emerald-200">
                  {result.userId === userId && saved.newBadges.length > 0 && (
                    <section className="my-3 grid gap-3 sm:grid-cols-2">
                      <h2 className="col-span-full text-lg font-bold text-amber-200">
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
                        <p className="mt-2 font-bold text-amber-200">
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
        className="mt-7 rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-200"
        onClick={onBackToLobby}
        disabled={pending}
        type="button"
      >
        {pending ? "Returning..." : "Back to lobby"}
      </button>
      {actionError && (
        <p role="alert" className="mt-3 text-sm text-rose-200">
          {actionError}
        </p>
      )}
    </main>
  );
}

function GameMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center px-5">
      <h1 className="text-3xl font-bold text-white">{title}</h1>
      <p className="mt-3 text-slate-400">{message}</p>
      <Link className="mt-6 font-semibold text-cyan-300" to="/">
        Home
      </Link>
    </main>
  );
}

function formatTime(milliseconds: number): string {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
