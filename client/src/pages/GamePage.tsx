import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import {
  GAME_COUNTDOWN_SECONDS,
  GAME_PROGRESS_THROTTLE_MS,
  QUIZ_TARGET_SCORE,
  roomJoinSchema,
  SOCKET_EVENTS,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import { useGlobalLoading } from "../components/GlobalLoader.js";
import { Results } from "./Results.js";
import { MathDuelView } from "./MathDuelView.js";
import "./CsQuizView.css";
import "./TypeBattleView.css";
import { TypeBattleStream } from "./TypeBattleStream.js";

function formatQuizClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function GamePage() {
  const { room } = useSocket();
  if (room?.mode === "math-duel") return <MathDuelView key={room.matchId} />;
  return room?.mode === "cs-quiz" ? (
    <CsQuizView key={room.matchId} />
  ) : (
    <TypeBattleView key={room?.matchId} />
  );
}

function CsQuizView() {
  const beginGlobalLoading = useGlobalLoading();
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
    acceptJoinedRoomSnapshot,
    markRoomEnded,
    leaveRoom: requestRoomLeave,
  } = useSocket();
  const [now, setNow] = useState(Date.now());
  const [answer, setAnswer] = useState("");
  const [answerPending, setAnswerPending] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [screenEffect, setScreenEffect] = useState<"wrong" | "correct" | null>(
    null,
  );
  const [animatedPlayerId, setAnimatedPlayerId] = useState<string | null>(null);
  const [showStartFlash, setShowStartFlash] = useState(false);
  const [actionError, setActionError] = useState("");
  const [joiningError, setJoiningError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [rematching, setRematching] = useState(false);
  const attemptedJoinCode = useRef<string | null>(null);
  const answerInputRef = useRef<HTMLInputElement>(null);
  const hasShownStartFlash = useRef(false);
  const lastCountdownStartsAt = useRef<number | null>(null);
  const lastWrongLockedUntil = useRef<number | null>(null);
  const lastWonRoundNextAt = useRef<number | null>(null);
  const lastAnimatedRoundNextAt = useRef<number | null>(null);
  const roomCode = roomJoinSchema.safeParse({ code: rawCode }).success
    ? roomJoinSchema.parse({ code: rawCode }).code
    : "";
  const activeRoom = room?.code === roomCode ? room : null;

  useEffect(() => {
    attemptedJoinCode.current = null;
    hasShownStartFlash.current = false;
    lastCountdownStartsAt.current = null;
    setShowStartFlash(false);
    setJoiningError("");
  }, [roomCode]);

  useEffect(() => {
    if (!countdown || lastCountdownStartsAt.current === countdown.startsAt)
      return;
    lastCountdownStartsAt.current = countdown.startsAt;
    hasShownStartFlash.current = false;
    setShowStartFlash(false);
  }, [countdown]);

  useEffect(() => {
    if (connected || (!leaving && !rematching)) return;
    setLeaving(false);
    setRematching(false);
    setActionError("Connection lost. Please try that room action again.");
  }, [connected, leaving, rematching]);

  function leaveMatch() {
    if (!activeRoom || leaving) return;
    setActionError("");
    setLeaving(true);
    void requestRoomLeave()
      .catch((error: unknown) => {
        setActionError(
          error instanceof Error ? error.message : "Could not leave the room.",
        );
      })
      .finally(() => setLeaving(false));
  }

  useEffect(() => {
    if (!connected || !socket || !roomCode || activeRoom) return;
    if (attemptedJoinCode.current === roomCode) return;
    attemptedJoinCode.current = roomCode;
    const finishGlobalLoading = beginGlobalLoading();
    void runRoomAction(
      socket,
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomJoin, {
          code: roomCode,
        }),
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
      { type: "join", userId: session?.user.id ?? "", code: roomCode },
    )
      .then((outcome) => {
        if (outcome.kind === "unknown") {
          if (outcome.snapshot) acceptRoomSnapshot(outcome.snapshot);
          setJoiningError(outcome.message);
        } else if (outcome.kind === "recovered") {
          acceptJoinedRoomSnapshot(outcome.snapshot);
        } else if (!outcome.result.ok) {
          setJoiningError(outcome.result.message);
          if (outcome.result.code === "ROOM_NOT_FOUND")
            markRoomEnded(outcome.result.message, null, roomCode);
        } else acceptJoinedRoomSnapshot(outcome.result.snapshot);
      })
      .catch((cause: unknown) => {
        setJoiningError(
          cause instanceof Error ? cause.message : "Could not join the arena.",
        );
      })
      .finally(finishGlobalLoading);
  }, [
    connected,
    socket,
    roomCode,
    activeRoom,
    acceptRoomSnapshot,
    acceptJoinedRoomSnapshot,
    markRoomEnded,
    beginGlobalLoading,
  ]);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 50);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    if (gameQuestion) setClockOffset(gameQuestion.serverNow - Date.now());
    else if (countdown) setClockOffset(countdown.serverNow - Date.now());
  }, [gameQuestion, countdown]);
  useEffect(() => {
    if (!gameAnswerResult) return;
    setAnswerPending(false);
    if (lastWrongLockedUntil.current === gameAnswerResult.lockedUntil) return;
    const serverTime = Date.now() + clockOffset;
    if (gameAnswerResult.lockedUntil <= serverTime) return;
    lastWrongLockedUntil.current = gameAnswerResult.lockedUntil;
    setScreenEffect("wrong");
    const timeout = window.setTimeout(() => {
      setScreenEffect((current) => (current === "wrong" ? null : current));
    }, 520);
    return () => window.clearTimeout(timeout);
  }, [gameAnswerResult, clockOffset]);
  useEffect(() => {
    if (gameRound) setAnswerPending(false);
  }, [gameRound]);
  useEffect(() => {
    if (
      !gameRound?.winnerId ||
      lastAnimatedRoundNextAt.current === gameRound.nextAt
    )
      return;
    lastAnimatedRoundNextAt.current = gameRound.nextAt;
    setAnimatedPlayerId(gameRound.winnerId);
    const timeout = window.setTimeout(() => setAnimatedPlayerId(null), 650);
    return () => window.clearTimeout(timeout);
  }, [gameRound]);
  useEffect(() => {
    if (!gameRound || !session?.user.id) return;
    if (gameRound.winnerId !== session.user.id) return;
    if (lastWonRoundNextAt.current === gameRound.nextAt) return;
    lastWonRoundNextAt.current = gameRound.nextAt;
    setScreenEffect("correct");
    const timeout = window.setTimeout(() => {
      setScreenEffect((current) => (current === "correct" ? null : current));
    }, 520);
    return () => window.clearTimeout(timeout);
  }, [gameRound, session?.user.id]);
  const serverNow = now + clockOffset;
  const startsIn = countdown ? Math.max(0, countdown.startsAt - serverNow) : 0;
  const showInitialCountdown =
    activeRoom?.status === "countdown" ||
    showStartFlash ||
    (gameQuestion?.questionNumber === 1 && !hasShownStartFlash.current);
  const remainingMs = gameQuestion
    ? Math.max(0, gameQuestion.endsAt - serverNow)
    : 0;
  const lockoutMs = gameAnswerResult
    ? Math.max(0, gameAnswerResult.lockedUntil - serverNow)
    : 0;
  useEffect(() => {
    if (
      !gameQuestion ||
      gameQuestion.questionNumber !== 1 ||
      startsIn > 0 ||
      hasShownStartFlash.current
    )
      return;
    hasShownStartFlash.current = true;
    setShowStartFlash(true);
    const timeout = window.setTimeout(() => setShowStartFlash(false), 460);
    return () => window.clearTimeout(timeout);
  }, [gameQuestion, startsIn]);
  const questionNumber = gameQuestion?.questionNumber;
  useEffect(() => {
    if (questionNumber !== undefined) setAnswer("");
  }, [questionNumber]);
  useEffect(() => {
    if (
      gameQuestion &&
      !gameRound &&
      !showInitialCountdown &&
      activeRoom?.status === "playing"
    ) {
      answerInputRef.current?.focus({ preventScroll: true });
    }
  }, [
    activeRoom?.status,
    gameQuestion?.questionNumber,
    gameRound,
    lockoutMs === 0,
    showInitialCountdown,
  ]);
  const scores = gameRound?.scores ?? gameScores?.players ?? [];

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
          void runRoomAction(
            socket,
            (timeoutMs) =>
              socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomRematch, {
                matchId: activeRoom.matchId,
              }),
            (timeoutMs) =>
              socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
            {
              type: "rematch",
              userId: session?.user.id ?? "",
              roomId: activeRoom.roomId,
            },
          ).then((outcome) => {
            setRematching(false);
            if (outcome.kind === "unknown") {
              if (outcome.snapshot) acceptRoomSnapshot(outcome.snapshot);
              setActionError(outcome.message);
            } else if (outcome.kind === "recovered") {
              acceptRoomSnapshot(outcome.snapshot);
              clearGameEnd(activeRoom.matchId);
            } else if (!outcome.result.ok) {
              setActionError(outcome.result.message);
            } else {
              acceptRoomSnapshot(outcome.result.snapshot);
              clearGameEnd(activeRoom.matchId);
            }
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
      answerPending ||
      lockoutMs > 0 ||
      gameRound ||
      activeRoom?.status !== "playing"
    )
      return;
    socket.emit(SOCKET_EVENTS.gameAnswer, {
      text: answer.slice(0, 100),
      matchId: activeRoom.matchId,
    });
    setAnswerPending(true);
    setAnswer("");
    answerInputRef.current?.focus({ preventScroll: true });
  }

  return (
    <main
      className={`arena-page cs-quiz-page ${
        screenEffect === "wrong" ? "is-shaking" : ""
      }`}
    >
      <div
        aria-hidden="true"
        className="arenas-grid-base cs-quiz-background-base"
      />
      <div
        aria-hidden="true"
        className="arenas-grid-wave cs-quiz-background-wave"
      />
      <div aria-hidden="true" className="cs-quiz-background-glow" />
      {screenEffect && (
        <div
          aria-hidden="true"
          className={`arena-screen-fx ${
            screenEffect === "wrong"
              ? "arena-screen-fx--wrong"
              : "arena-screen-fx--correct"
          }`}
        />
      )}
      <div className="cs-quiz-layout">
        <header className="cs-quiz-topbar">
          <button
            aria-busy={leaving}
            className="cs-quiz-exit"
            disabled={leaving}
            onClick={leaveMatch}
            type="button"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            {leaving ? "Leaving..." : "Exit Arena"}
          </button>
          <span aria-label="LEAP" className="cs-quiz-wordmark">
            LEAP
          </span>
        </header>

        <section aria-label="CS Quiz arena" className="cs-quiz-center">
          <div className="cs-quiz-timer-block">
            <span className="cs-quiz-time-label">Time Remaining</span>
            <div aria-live="polite" className="cs-quiz-time-value">
              {showInitialCountdown && startsIn > 0
                ? Math.ceil(startsIn / 1000)
                : gameQuestion
                  ? formatQuizClock(Math.ceil(remainingMs / 1000))
                  : "Loading"}
            </div>
            <p className="cs-quiz-round-label">
              {gameQuestion
                ? `Question ${gameQuestion.questionNumber} / First to ${QUIZ_TARGET_SCORE} points`
                : startsIn > 0
                  ? "Match starting"
                  : "Waiting for question"}
            </p>
          </div>
          <section
            aria-label="Player correct answers"
            className="cs-quiz-player-cards"
          >
            {activeRoom.players.map((player) => {
              const playerScore = scores.find(
                (score) => score.userId === player.userId,
              );
              const isMe = player.userId === session?.user.id;
              return (
                <div
                  key={player.userId}
                  className={`cs-quiz-player-card ${isMe ? "is-self" : ""} ${animatedPlayerId === player.userId ? "is-correct-answer" : ""}`}
                  aria-label={`${player.username}: ${playerScore?.correctAnswers ?? 0} correct answers${isMe ? ", you" : ""}`}
                >
                  <span className="cs-quiz-player-name" title={player.username}>
                    {player.username}
                  </span>
                  <span className="cs-quiz-player-count">
                    {playerScore?.correctAnswers ?? 0}
                    <small>correct</small>
                  </span>
                  {isMe && <span className="cs-quiz-player-you">YOU</span>}
                  {!player.connected && (
                    <span className="cs-quiz-player-status">RECONNECTING</span>
                  )}
                </div>
              );
            })}
          </section>
          <section
            aria-label="Quiz question and answer"
            className="arena-question-panel cs-quiz-question-panel rounded-2xl border border-slate-800 bg-slate-900/80 p-5 sm:p-7"
          >
            {gameQuestion ? (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="arena-player-tag capitalize">
                      {gameQuestion.difficulty}
                    </span>
                    <span className="text-xs uppercase tracking-[0.12em] text-slate-400">
                      {gameQuestion.points}{" "}
                      {gameQuestion.points === 1 ? "point" : "points"}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">
                    Type the exact answer below
                  </span>
                </div>
                <div className="arena-quiz-prompt rounded-xl border border-[#252525] bg-slate-950 p-5">
                  <p className="cs-quiz-question-text">{gameQuestion.text}</p>
                </div>
                {gameRound ? (
                  <div
                    aria-live="polite"
                    className={`arena-round-feedback mt-5 rounded-xl border p-4 text-sm text-white ${
                      gameRound.winnerId === session?.user.id
                        ? "arena-feedback--success"
                        : gameRound.winnerId
                          ? ""
                          : "arena-feedback--error"
                    }`}
                  >
                    {gameRound.winnerId
                      ? `${activeRoom.players.find((player) => player.userId === gameRound.winnerId)?.username ?? "A player"} got it`
                      : "Time's up"}
                    . The answer was <strong>{gameRound.answer}</strong>.
                  </div>
                ) : (
                  <form
                    className="cs-quiz-answer-form mt-5 flex gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitAnswer();
                    }}
                  >
                    <input
                      autoFocus
                      ref={answerInputRef}
                      maxLength={100}
                      value={answer}
                      onChange={(event) => setAnswer(event.target.value)}
                      onBlur={(event) => {
                        const target = event.relatedTarget;
                        if (
                          target instanceof HTMLElement &&
                          target.closest("button, a, input, textarea, select")
                        ) {
                          return;
                        }
                        window.requestAnimationFrame(() => {
                          if (gameQuestion && !gameRound && remainingMs > 0)
                            answerInputRef.current?.focus({
                              preventScroll: true,
                            });
                        });
                      }}
                      disabled={!gameQuestion || remainingMs === 0}
                      placeholder="ENTER YOUR ANSWER..."
                      aria-label="Answer input"
                      className="arena-answer-input cs-quiz-answer-input min-w-0 flex-1 rounded-xl border border-[#252525] bg-slate-950 px-4 py-3 font-mono text-white outline-none transition-colors placeholder:font-sans placeholder:text-slate-500 disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={
                        answerPending ||
                        lockoutMs > 0 ||
                        !answer.trim() ||
                        remainingMs === 0
                      }
                      className="arena-primary-button cs-quiz-submit-button rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-200 disabled:opacity-50"
                    >
                      Submit
                    </button>
                  </form>
                )}
              </>
            ) : (
              <p aria-live="polite" className="cs-quiz-loading-message">
                {startsIn > 0 ? "Get Ready" : "Loading question..."}
              </p>
            )}
          </section>
        </section>
        {actionError && (
          <p
            role="alert"
            className="arena-feedback--error mt-3 text-sm text-rose-200"
          >
            {actionError}
          </p>
        )}
      </div>
      {showInitialCountdown && (
        <div
          aria-live="polite"
          aria-label="Match starting"
          className="cs-quiz-countdown-overlay"
        >
          <span
            key={
              showStartFlash
                ? "start"
                : startsIn > 0
                  ? Math.ceil(startsIn / 1000)
                  : "loading"
            }
            className={`cs-quiz-countdown-value ${showStartFlash ? "is-start" : ""}`}
          >
            {showStartFlash
              ? "START"
              : startsIn > 0
                ? Math.ceil(startsIn / 1000)
                : "Loading questions..."}
          </span>
        </div>
      )}
    </main>
  );
}

function TypeBattleView() {
  const beginGlobalLoading = useGlobalLoading();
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
    acceptJoinedRoomSnapshot,
    markRoomEnded,
    leaveRoom: requestRoomLeave,
  } = useSocket();
  const [now, setNow] = useState(Date.now());
  const [typed, setTyped] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [wrongChars, setWrongChars] = useState(0);
  const [visibleCountdownStartAt, setVisibleCountdownStartAt] = useState<
    number | null
  >(null);
  const [fadeCountdownOverlay, setFadeCountdownOverlay] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [actionError, setActionError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [rematching, setRematching] = useState(false);
  const attemptedJoinCode = useRef<string | null>(null);
  const typingAreaRef = useRef<HTMLDivElement>(null);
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
    if (!activeRoom || leaving) return;
    setActionError("");
    setLeaving(true);
    void requestRoomLeave()
      .catch((error: unknown) => {
        setActionError(
          error instanceof Error ? error.message : "Could not leave the room.",
        );
      })
      .finally(() => setLeaving(false));
  }

  useEffect(() => {
    if (!connected || !socket || !roomCode || activeRoom) return;
    if (attemptedJoinCode.current === roomCode) return;
    attemptedJoinCode.current = roomCode;
    const finishGlobalLoading = beginGlobalLoading();
    void runRoomAction(
      socket,
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomJoin, {
          code: roomCode,
        }),
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
      { type: "join", userId: session?.user.id ?? "", code: roomCode },
    )
      .then((outcome) => {
        if (outcome.kind === "unknown") {
          if (outcome.snapshot) acceptRoomSnapshot(outcome.snapshot);
          setActionError(outcome.message);
        } else if (outcome.kind === "recovered") {
          acceptJoinedRoomSnapshot(outcome.snapshot);
        } else if (!outcome.result.ok) {
          setActionError(outcome.result.message);
          if (outcome.result.code === "ROOM_NOT_FOUND")
            markRoomEnded(outcome.result.message, null, roomCode);
        } else acceptJoinedRoomSnapshot(outcome.result.snapshot);
      })
      .catch((cause: unknown) => {
        setActionError(
          cause instanceof Error ? cause.message : "Could not join the arena.",
        );
      })
      .finally(finishGlobalLoading);
  }, [
    connected,
    socket,
    roomCode,
    activeRoom,
    acceptRoomSnapshot,
    acceptJoinedRoomSnapshot,
    markRoomEnded,
    beginGlobalLoading,
  ]);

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
    const matchId = activeRoom?.matchId;
    if (
      !matchId ||
      activeRoom.status !== "playing" ||
      pendingProgress.current === null
    )
      return;
    const delay = Math.max(
      0,
      GAME_PROGRESS_THROTTLE_MS - (Date.now() - lastSentAt.current),
    );
    const timeout = window.setTimeout(() => {
      if (!socket?.connected || pendingProgress.current === null) return;
      socket.emit(SOCKET_EVENTS.gameProgress, {
        correctChars: pendingProgress.current,
        matchId,
      });
      pendingProgress.current = null;
      lastSentAt.current = Date.now();
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [typed, socket, activeRoom?.matchId, activeRoom?.status, connected]);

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
  const typingMatchReady =
    activeRoom?.status === "playing" &&
    stream.length > 0 &&
    !gameEnd &&
    (startsIn === null || startsIn <= 0);
  const isInitialCountdown =
    visibleCountdownStartAt !== null &&
    countdown?.startsAt === visibleCountdownStartAt;
  const canType = typingMatchReady && !isInitialCountdown;
  const countdownNumber =
    startsIn !== null && startsIn > 0
      ? Math.min(GAME_COUNTDOWN_SECONDS, Math.ceil(startsIn / 1000))
      : startsIn === null && activeRoom?.status === "countdown"
        ? GAME_COUNTDOWN_SECONDS
        : null;
  useEffect(() => {
    if (activeRoom?.status !== "countdown" || !countdown || !session?.user.id)
      return;

    const key = `leap:type-battle-countdown:${activeRoom.roomId}:${session.user.id}`;
    try {
      if (window.sessionStorage.getItem(key) === String(countdown.startsAt))
        return;
      window.sessionStorage.setItem(key, String(countdown.startsAt));
    } catch {
      // The component state still prevents repeats if browser storage is unavailable.
    }
    setFadeCountdownOverlay(false);
    setVisibleCountdownStartAt(countdown.startsAt);
  }, [activeRoom?.roomId, activeRoom?.status, countdown, session?.user.id]);

  useEffect(() => {
    if (!isInitialCountdown || !typingMatchReady) return;
    setFadeCountdownOverlay(true);
    const finishTimer = window.setTimeout(() => {
      setVisibleCountdownStartAt(null);
      setFadeCountdownOverlay(false);
    }, 180);
    return () => window.clearTimeout(finishTimer);
  }, [isInitialCountdown, typingMatchReady]);

  useEffect(() => {
    if (!canType || gameEnd) return;
    const typingArea = typingAreaRef.current;
    const activeElement = document.activeElement;
    if (!typingArea) return;
    if (activeElement === typingArea) return;
    if (
      activeElement instanceof HTMLElement &&
      activeElement.closest(
        "button, a, input, textarea, select, [contenteditable='true']",
      )
    )
      return;
    typingArea.focus({ preventScroll: true });
  }, [activeRoom?.status, canType, gameEnd, gameProgress, stream.length]);
  const visibleProgress = (gameProgress?.players ?? []).filter((player) =>
    activeRoom?.players.some(
      (roomPlayer) => roomPlayer.userId === player.userId,
    ),
  );
  const eligibleProgress = visibleProgress.filter(
    (player) =>
      !activeRoom?.players.find(
        (roomPlayer) => roomPlayer.userId === player.userId,
      )?.forfeited,
  );
  const leader = eligibleProgress.reduce(
    (best, player) => Math.max(best, player.correctChars),
    0,
  );
  const playersAtLead = eligibleProgress.filter(
    (player) => player.correctChars === leader,
  );
  const leadingPlayerId =
    leader > 0 && playersAtLead.length === 1 ? playersAtLead[0]?.userId : null;
  const leadingPlayerName = activeRoom?.players.find(
    (player) => player.userId === leadingPlayerId,
  )?.username;
  const accuracy =
    typed + wrongChars === 0
      ? 100
      : Math.round((typed / (typed + wrongChars)) * 100);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key.length !== 1 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      gameEnd ||
      !activeRoom ||
      !canType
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
      setWrongChars((count) => count + 1);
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
          void runRoomAction(
            socket,
            (timeoutMs) =>
              socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomRematch, {
                matchId: activeRoom.matchId,
              }),
            (timeoutMs) =>
              socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
            {
              type: "rematch",
              userId: session?.user.id ?? "",
              roomId: activeRoom.roomId,
            },
          ).then((outcome) => {
            setRematching(false);
            if (outcome.kind === "unknown") {
              if (outcome.snapshot) acceptRoomSnapshot(outcome.snapshot);
              setActionError(outcome.message);
            } else if (outcome.kind === "recovered") {
              acceptRoomSnapshot(outcome.snapshot);
              clearGameEnd(activeRoom.matchId);
            } else if (!outcome.result.ok) {
              setActionError(outcome.result.message);
            } else {
              acceptRoomSnapshot(outcome.result.snapshot);
              clearGameEnd(activeRoom.matchId);
            }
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
    <main className="arena-page type-battle-page">
      <div className="type-battle-layout">
        <header className="type-battle-topbar">
          <button
            aria-busy={leaving}
            className="type-battle-exit"
            disabled={leaving}
            onClick={leaveMatch}
            type="button"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            {leaving ? "Leaving..." : "Exit Arena"}
          </button>
          <span aria-label="LEAP" className="type-battle-wordmark">
            LEAP
          </span>
        </header>

        <section aria-label="Type Battle arena" className="type-battle-center">
          <div className="type-battle-stats">
            <div className="type-battle-stat">
              <span>WPM</span>
              <strong>
                {visibleProgress.find(
                  (player) => player.userId === session?.user.id,
                )?.wpm ?? 0}
              </strong>
            </div>
            <div className="type-battle-stat">
              <span>Accuracy</span>
              <strong>{accuracy}%</strong>
            </div>
            <div className="type-battle-stat">
              <span>Time</span>
              <strong className="is-time">
                {startsIn !== null && startsIn > 0
                  ? Math.ceil(startsIn / 1000)
                  : remainingMs !== null
                    ? formatTime(remainingMs)
                    : "Syncing"}
              </strong>
            </div>
          </div>

          <p aria-live="polite" className="type-battle-leader">
            {leadingPlayerName ? (
              <>
                Leader <span>{leadingPlayerName}</span>
              </>
            ) : null}
          </p>

          <section
            aria-label="Live player progress"
            className="type-battle-player-strip"
          >
            {activeRoom.players.map((profile) => {
              const player = visibleProgress.find(
                (item) => item.userId === profile.userId,
              );
              const isMe = profile.userId === session?.user.id;
              return (
                <div
                  className={`type-battle-player ${isMe ? "is-self" : ""}`}
                  key={profile.userId}
                  aria-label={`${profile.username}: ${player?.correctChars ?? 0} correct characters, ${player?.wpm ?? 0} WPM${isMe ? ", you" : ""}${profile.connected ? "" : ", reconnecting"}`}
                >
                  <span
                    className="type-battle-player-name"
                    title={profile.username}
                  >
                    {profile.username}
                    {isMe ? " (you)" : ""}
                  </span>
                  <span className="type-battle-player-progress">
                    {player?.correctChars ?? 0} chars
                    <i aria-hidden="true" />
                    {player?.wpm ?? 0} WPM
                  </span>
                  {!profile.connected && (
                    <span className="type-battle-reconnecting">
                      Reconnecting
                    </span>
                  )}
                </div>
              );
            })}
          </section>

          <div
            ref={typingAreaRef}
            className="type-battle-stream"
            onKeyDown={onKeyDown}
            onBlur={(event) => {
              const target = event.relatedTarget;
              if (
                target instanceof HTMLElement &&
                target.closest(
                  "button, a, input, textarea, select, [contenteditable='true']",
                )
              )
                return;
              window.requestAnimationFrame(() => {
                if (!canType || gameEnd) return;
                const activeElement = document.activeElement;
                if (
                  activeElement instanceof HTMLElement &&
                  activeElement !== typingAreaRef.current &&
                  activeElement.closest(
                    "button, a, input, textarea, select, [contenteditable='true']",
                  )
                )
                  return;
                typingAreaRef.current?.focus({ preventScroll: true });
              });
            }}
            tabIndex={0}
            autoFocus
            aria-label="Typing area. Type the highlighted stream. Wrong keys do not advance progress."
          >
            {stream ? (
              <TypeBattleStream text={stream} typed={typed} wrong={wrong} />
            ) : (
              <span className="type-battle-waiting">
                Waiting for the word stream...
              </span>
            )}
          </div>

          <p aria-live="polite" className="type-battle-hint">
            {!stream
              ? activeRoom.status === "countdown"
                ? "Match starting"
                : "Waiting for the word stream..."
              : typed === 0
                ? "Start typing to begin"
                : ""}
          </p>
        </section>

        {actionError && (
          <p role="alert" className="type-battle-error">
            {actionError}
          </p>
        )}
      </div>
      {isInitialCountdown && (
        <div
          aria-live="polite"
          aria-label="Type Battle countdown"
          className={`type-battle-countdown-overlay ${fadeCountdownOverlay ? "is-fading" : ""}`}
        >
          <span
            key={countdownNumber ?? "loading"}
            className="type-battle-countdown-value"
          >
            {countdownNumber ?? "Loading stream..."}
          </span>
        </div>
      )}
    </main>
  );
}

function GameMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="arena-page arena-message-page mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center px-5">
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
