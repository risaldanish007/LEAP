import { useEffect, useRef, useState } from "react";
import {
  GAME_COUNTDOWN_SECONDS,
  MATH_MAX_ANSWER_LENGTH,
  SOCKET_EVENTS,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import { Results } from "./Results.js";
import "./MathDuelView.css";

export function MathDuelView() {
  const { session } = useAuth();
  const {
    room,
    socket,
    connected,
    countdown,
    gameProblem: problem,
    gameMathResult,
    gameScores,
    gameEnd,
    socketError,
    connectionError,
    leaveRoom,
    clearGameEnd,
    acceptRoomSnapshot,
  } = useSocket();
  const [answer, setAnswer] = useState("");
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const userId = session?.user.id ?? "";

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 50);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    if (problem) setOffset(problem.serverNow - Date.now());
    else if (countdown) setOffset(countdown.serverNow - Date.now());
  }, [problem, countdown]);
  useEffect(() => {
    setAnswer("");
  }, [problem?.attemptToken, connected]);

  const serverNow = now + offset;
  const startsIn = countdown ? Math.max(0, countdown.startsAt - serverNow) : 0;
  const countingDown = room?.status === "countdown" && startsIn > 0;
  const frozen = Boolean(problem && problem.lockedUntil > serverNow);
  const playing = room?.status === "playing" && Boolean(problem) && !gameEnd;
  const remaining = problem
    ? Math.max(0, Math.ceil((problem.endsAt - serverNow) / 1000))
    : (room?.timerSeconds ?? 0);
  const ready = playing && connected && !frozen && remaining > 0;
  const canSubmit =
    ready && Boolean(problem && serverNow >= problem.availableAt);

  useEffect(() => {
    // Focus on start, resume, and thaw, but respect intentional focus elsewhere.
    if (
      ready &&
      (document.activeElement === document.body ||
        document.activeElement === inputRef.current)
    )
      inputRef.current?.focus();
  }, [ready, problem?.problemId]);

  async function rematch() {
    if (!room || !socket || !connected || pending) return;
    setPending(true);
    setActionError("");
    try {
      const outcome = await runRoomAction(
        socket,
        (ms) =>
          socket
            .timeout(ms)
            .emitWithAck(SOCKET_EVENTS.roomRematch, { matchId: room.matchId }),
        (ms) => socket.timeout(ms).emitWithAck(SOCKET_EVENTS.roomSync),
        { type: "rematch", userId, roomId: room.roomId },
      );
      if (outcome.kind === "unknown") {
        if (outcome.snapshot) acceptRoomSnapshot(outcome.snapshot);
        setActionError(outcome.message);
      } else if (outcome.kind === "recovered") {
        acceptRoomSnapshot(outcome.snapshot);
        clearGameEnd(room.matchId);
      } else if (!outcome.result.ok) setActionError(outcome.result.message);
      else {
        acceptRoomSnapshot(outcome.result.snapshot);
        clearGameEnd(room.matchId);
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not return to lobby.",
      );
    } finally {
      setPending(false);
    }
  }

  if (!room) return null;
  if (gameEnd && room.status !== "playing" && room.status !== "countdown")
    return (
      <Results
        code={room.code}
        mode={room.mode}
        gameEnd={gameEnd}
        userId={userId}
        onBackToLobby={() => void rematch()}
        actionError={actionError}
        pending={pending || !connected}
      />
    );
  if (room.status === "lobby") return null;

  return (
    <main className="math-duel-page">
      <div
        className={`math-duel-arena${countingDown ? " is-counting-down" : ""}`}
      >
        <header className="math-duel-header">
          <button
            type="button"
            disabled={!connected || pending}
            onClick={() => {
              setPending(true);
              setActionError("");
              void leaveRoom()
                .catch((error: unknown) => {
                  setActionError(
                    error instanceof Error
                      ? error.message
                      : "Could not leave room.",
                  );
                })
                .finally(() => setPending(false));
            }}
          >
            Leave match
          </button>
          <span>
            MATH DUEL <span className="math-duel-muted">/ 1v1</span>
          </span>
          <span className="math-duel-brand">LEAP</span>
        </header>

        <section className="math-duel-clock" aria-label="Remaining match time">
          <span>TIME REMAINING</span>
          <strong>
            {Math.floor(remaining / 60)}:
            {String(remaining % 60).padStart(2, "0")}
          </strong>
        </section>

        <section className="math-duel-scores" aria-label="Player scores">
          {room.players.map((player) => (
            <div
              className={`math-duel-player${player.userId === userId ? " is-self" : ""}`}
              key={player.userId}
            >
              <p>
                {player.username} {player.userId === userId && <span>YOU</span>}
              </p>
              <strong>
                {gameScores?.players.find(
                  (score) => score.userId === player.userId,
                )?.points ?? 0}
              </strong>
              <small>{player.connected ? "POINTS" : "RECONNECTING"}</small>
            </div>
          ))}
        </section>

        <section className="math-duel-problem" aria-label="Current problem">
          <p className="math-duel-eyebrow">
            PROBLEM {problem?.problemNumber ?? 1}
          </p>
          <h1>{problem?.text ?? "Get ready"}</h1>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const text = answer.trim();
              if (!socket || !problem || !canSubmit || !/^[0-9]+$/.test(text))
                return;
              socket.emit(SOCKET_EVENTS.gameAnswer, {
                matchId: problem.matchId,
                problemId: problem.problemId,
                attemptToken: problem.attemptToken,
                text,
              });
              setAnswer("");
              inputRef.current?.focus();
            }}
          >
            <label className="sr-only" htmlFor="math-answer">
              Your answer
            </label>
            <input
              ref={inputRef}
              id="math-answer"
              inputMode="numeric"
              autoComplete="off"
              maxLength={MATH_MAX_ANSWER_LENGTH}
              value={answer}
              readOnly={!ready}
              aria-describedby="math-answer-status"
              placeholder="Your answer"
              onChange={(event) => {
                if (/^[0-9]*$/.test(event.target.value))
                  setAnswer(event.target.value);
              }}
            />
            <button type="submit" disabled={!canSubmit || !answer}>
              Submit <span aria-hidden="true">↵</span>
            </button>
          </form>
          <p
            id="math-answer-status"
            className={`math-duel-feedback${frozen ? " is-frozen" : ""}`}
            role="status"
          >
            {!connected
              ? "Reconnecting..."
              : frozen
                ? `Try again in ${Math.max(0, (problem!.lockedUntil - serverNow) / 1000).toFixed(1)}s`
                : remaining === 0
                  ? "Match complete. Saving results..."
                  : gameMathResult?.correct
                    ? `+${gameMathResult.pointsAwarded} points`
                    : "Press Enter to submit"}
          </p>
          <div className="math-duel-streak">
            <span>
              STREAK <strong>{problem?.streak ?? 0}</strong>
            </span>
            <span>
              MULTIPLIER <strong>{problem?.multiplier ?? 1}x</strong>
            </span>
          </div>
        </section>
        {(actionError || socketError || connectionError) && (
          <p className="math-duel-error" role="alert">
            {actionError || socketError?.message || connectionError}
          </p>
        )}
      </div>
      {countingDown && (
        <div
          className="math-duel-countdown"
          aria-label="Math Duel countdown"
          role="status"
        >
          <span key={Math.ceil(startsIn / 1000)}>
            {Math.min(GAME_COUNTDOWN_SECONDS, Math.ceil(startsIn / 1000))}
          </span>
        </div>
      )}
    </main>
  );
}
