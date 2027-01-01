import { useEffect, useRef, useState } from "react";
import { Check, Clock, Settings2 } from "lucide-react";
import {
  GAME_MODES,
  SOCKET_EVENTS,
  TIMER_OPTIONS,
  type RoomState,
} from "@leap/shared";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import "../pages/CreateRoomPage.css";

export function ChangeGame({
  room,
  disabled,
}: {
  room: RoomState;
  disabled: boolean;
}) {
  const { socket, connected, acceptRoomSnapshot } = useSocket();
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState(room.mode);
  const [timer, setTimer] = useState(room.timerSeconds ?? 60);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const duration = mode === "cs-quiz" ? null : timer;
  const unchanged = mode === room.mode && duration === room.timerSeconds;
  useEffect(() => {
    if (dialog.current?.open) dialog.current.close();
  }, [room.roomId, room.mode, room.timerSeconds, room.matchId]);

  async function confirm() {
    if (
      !socket ||
      !connected ||
      pending ||
      unchanged ||
      disabled ||
      (mode === "math-duel" && room.size !== 2)
    )
      return;
    const settings = {
      roomId: room.roomId,
      version: room.version,
      mode,
      timerSeconds: duration,
    };
    setPending(true);
    setError("");
    const outcome = await runRoomAction(
      socket,
      (ms) =>
        socket.timeout(ms).emitWithAck(SOCKET_EVENTS.roomChangeGame, settings),
      (ms) => socket.timeout(ms).emitWithAck(SOCKET_EVENTS.roomSync),
      { type: "changeGame", userId: room.hostId, settings },
    );
    setPending(false);
    if (!dialog.current?.open) return;
    if (outcome.kind === "unknown") return setError(outcome.message);
    if (outcome.kind === "ack" && !outcome.result.ok)
      return setError(outcome.result.message);
    if (outcome.kind === "recovered") acceptRoomSnapshot(outcome.snapshot);
    else if (outcome.result.ok) acceptRoomSnapshot(outcome.result.snapshot);
    dialog.current.close();
  }

  return (
    <>
      <button
        type="button"
        className="lobby-copy-button inline-flex items-center gap-2 rounded-xl border text-sm"
        aria-haspopup="dialog"
        disabled={!connected || disabled || pending}
        onClick={() => {
          setMode(room.mode);
          setTimer(room.timerSeconds ?? 60);
          setError("");
          dialog.current?.showModal();
        }}
      >
        <Settings2 size={16} aria-hidden="true" />
        Change Game
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="change-game-title"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        className="m-auto max-h-[90svh] w-[min(30rem,92vw)] overflow-y-auto rounded-2xl border border-white/10 bg-[#101012] p-6 text-left text-zinc-100 backdrop:bg-black/75"
      >
        <h2 id="change-game-title" className="text-xl font-semibold">
          Change Game
        </h2>
        <p className="mt-2 mb-5 text-sm text-zinc-400">
          Room {room.code} · {room.size} players max
        </p>
        <div className="grid gap-2">
          {GAME_MODES.map(({ id, name }) => {
            const unavailable = id === "math-duel" && room.size !== 2;
            return (
              <button
                key={id}
                type="button"
                className="create-mode-card h-12!"
                disabled={unavailable || pending}
                aria-label={name}
                aria-pressed={mode === id}
                onClick={() => setMode(id)}
              >
                <span className="create-mode-title">{name}</span>
                {unavailable ? (
                  <span className="text-xs">2-player rooms only</span>
                ) : (
                  mode === id && <Check className="text-[#bef264]" size={16} />
                )}
              </button>
            );
          })}
        </div>
        <fieldset className="mt-5" disabled={pending || mode === "cs-quiz"}>
          <legend className="create-field-label mb-2">
            <Clock size={14} />
            Duration {mode === "cs-quiz" && "· Per question"}
          </legend>
          <div className="create-choice-row">
            {TIMER_OPTIONS.map((seconds) => (
              <button
                type="button"
                className="create-choice-option justify-center!"
                key={seconds}
                aria-pressed={seconds === duration}
                onClick={() => setTimer(seconds)}
              >
                {seconds}s
              </button>
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="create-error">
            {error}
          </p>
        )}
        <div className="mt-6 flex items-center justify-end gap-5 text-sm">
          <button
            type="button"
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || unchanged || disabled || !connected}
            className="rounded-lg bg-[#bef264] px-4 py-3 font-semibold text-black disabled:opacity-40"
            onClick={() => void confirm()}
          >
            {pending ? "Saving…" : "Confirm"}
          </button>
        </div>
      </dialog>
    </>
  );
}
