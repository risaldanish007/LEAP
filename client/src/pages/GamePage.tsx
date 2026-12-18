import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { roomJoinSchema, SOCKET_EVENTS, type GameEnd } from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { LeaderBar } from "../components/LeaderBar.js";
import { titleForLevel } from "@leap/shared";

export function GamePage() {
  return <TypeBattleView />;
}

function TypeBattleView() {
  const { code: rawCode = "" } = useParams();
  const navigate = useNavigate();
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
  } = useSocket();
  const [now, setNow] = useState(Date.now());
  const [typed, setTyped] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const lastSentAt = useRef(0);
  const pendingProgress = useRef<number | null>(null);
  const roomCode = roomJoinSchema.safeParse({ code: rawCode }).success
    ? roomJoinSchema.parse({ code: rawCode }).code
    : "";
  const activeRoom = room?.code === roomCode ? room : null;

  useEffect(() => {
    if (!connected || !socket || !roomCode || activeRoom) return;
    if (!socketError) socket.emit(SOCKET_EVENTS.roomJoin, { code: roomCode });
  }, [connected, socket, roomCode, activeRoom, socketError]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 50);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (countdown) setClockOffset(countdown.serverNow - Date.now());
  }, [countdown]);

  useEffect(() => {
    if (activeRoom?.status === "lobby" && !gameEnd)
      navigate(`/room/${activeRoom.code}`, { replace: true });
  }, [activeRoom?.status, activeRoom?.code, gameEnd, navigate]);

  const requestedResultsReset = useRef(false);
  useEffect(() => {
    if (activeRoom?.status !== "results") {
      requestedResultsReset.current = false;
      return;
    }
    if (!gameEnd && socket && !requestedResultsReset.current) {
      const timeout = window.setTimeout(() => {
        requestedResultsReset.current = true;
        socket.emit(SOCKET_EVENTS.roomRematch, {});
      }, 250);
      return () => window.clearTimeout(timeout);
    }
  }, [activeRoom?.status, gameEnd, socket]);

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
          countdown.startsAt + activeRoom.timerSeconds * 1000 - serverNow,
        )
      : null;
  const stream = gameText?.text ?? "";
  const leader =
    gameProgress?.players.reduce(
      (best, player) => Math.max(best, player.correctChars),
      0,
    ) ?? 0;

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

  if (
    !roomCode ||
    socketError?.code === "ROOM_NOT_FOUND" ||
    socketError?.code === "ROOM_ENDED"
  ) {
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
        message={connectionError ?? "Connecting to the room…"}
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
        gameEnd={gameEnd}
        userId={session?.user.id ?? ""}
        onBackToLobby={() => {
          requestedResultsReset.current = true;
          socket?.emit(SOCKET_EVENTS.roomRematch, {});
          clearGameEnd();
        }}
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
            Type Battle · Room {activeRoom.code}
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
        ).map((player) => {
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
            <span className="text-slate-500">Waiting for the word stream…</span>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Click the text area to focus it.
        </p>
      </section>
      <Link
        className="mt-6 inline-block text-sm font-medium text-slate-400 hover:text-white"
        to={`/room/${activeRoom.code}`}
      >
        Back to lobby
      </Link>
    </main>
  );
}

function Results({
  code,
  gameEnd,
  userId,
  onBackToLobby,
}: {
  code: string;
  gameEnd: GameEnd;
  userId: string;
  onBackToLobby: () => void;
}) {
  const savedResults = gameEnd.xpSaved ? gameEnd.results : [];
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 pb-12 pt-24 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
        Type Battle · Room {code}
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
                {result.forfeited ? " · Forfeited" : ""}
              </span>
              <span className="text-sm text-slate-300">
                {result.correctChars} chars · {result.wpm} WPM
              </span>
              {saved && (
                <div className="w-full text-sm text-emerald-200">
                  +{saved.xpAwarded} XP
                  {result.userId === userId && (
                    <div className="mt-1 text-slate-300">
                      Total: {saved.totalXp.toLocaleString()} XP · Level{" "}
                      {saved.levelAfter} · {titleForLevel(saved.levelAfter)}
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
        type="button"
      >
        Back to lobby
      </button>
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
