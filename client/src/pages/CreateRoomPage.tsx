import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  GAME_MODES,
  ROOM_SIZES,
  SOCKET_EVENTS,
  TIMER_OPTIONS,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import "./CreateRoomPage.css";

export function CreateRoomPage() {
  const { session } = useAuth();
  const [searchParams] = useSearchParams();
  const {
    socket,
    room,
    socketError,
    connectionError,
    connected,
    clearSocketError,
    requestRoomNavigation,
    acceptRoomSnapshot,
  } = useSocket();
  const [size, setSize] = useState<(typeof ROOM_SIZES)[number]>(2);
  const [mode, setMode] = useState<"type-battle" | "cs-quiz">(
    searchParams.get("mode") === "cs-quiz" ? "cs-quiz" : "type-battle",
  );
  const [timerSeconds, setTimerSeconds] =
    useState<(typeof TIMER_OPTIONS)[number]>(60);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionErrorCode, setActionErrorCode] = useState<string | null>(null);

  useEffect(() => {
    if (!connected && creating) {
      setCreating(false);
      setActionError("Connection lost. Please try creating the room again.");
    }
  }, [connected, creating]);

  useEffect(() => {
    if (!room || !session?.user.id || room.hostId !== session.user.id) return;
    requestRoomNavigation(room.code);
  }, [room, session?.user.id, requestRoomNavigation]);

  async function createRoom() {
    if (!socket || !connected || creating) return;
    clearSocketError();
    setActionError("");
    setActionErrorCode(null);
    setCreating(true);
    const options =
      mode === "cs-quiz"
        ? { mode, size, timerSeconds: null }
        : { mode, size, timerSeconds };
    const outcome = await runRoomAction(
      socket,
      (timeoutMs) =>
        socket
          .timeout(timeoutMs)
          .emitWithAck(SOCKET_EVENTS.roomCreate, options),
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
      { type: "create", userId: session?.user.id ?? "" },
    );
    setCreating(false);
    if (outcome.kind === "unknown") {
      if (outcome.snapshot) acceptRoomSnapshot(outcome.snapshot);
      setActionError(outcome.message);
      return;
    }
    if (outcome.kind === "recovered") {
      acceptRoomSnapshot(outcome.snapshot);
      requestRoomNavigation(outcome.snapshot.code);
      return;
    }
    const result = outcome.result;
    if (!result.ok) {
      setActionError(result.message);
      setActionErrorCode(result.code);
      return;
    }
    acceptRoomSnapshot(result.snapshot);
    requestRoomNavigation(result.code);
  }

  const errorMessage = actionError || socketError?.message || connectionError;
  return (
    <main className="arena-page create-page">
      <div className="create-layout">
        <section aria-labelledby="create-page-title" className="create-config">
          <Link className="create-back-link" to="/">
            <span aria-hidden="true">←</span> Back to Arena
          </Link>

          <div className="create-intro">
            <p className="create-eyebrow">
              <span aria-hidden="true" />
              Arena setup / 01
            </p>
            <h1 id="create-page-title">Create Your Arena</h1>
            <p>
              Set the rules. Invite your friends. Let the competition begin.
            </p>
          </div>

          <div className="create-settings">
            <section
              aria-labelledby="create-mode-title"
              className="create-setting-group"
            >
              <div className="create-group-heading">
                <div>
                  <p className="create-step-label">01 / Game</p>
                  <h2 id="create-mode-title">Choose a mode</h2>
                </div>
                <span aria-hidden="true" className="create-group-index">
                  A
                </span>
              </div>
              <div className="create-mode-grid">
                {GAME_MODES.map((gameMode) => (
                  <ChoiceCard
                    description={
                      gameMode.id === "type-battle"
                        ? "Race through the same word stream."
                        : "Answer the same questions to score."
                    }
                    key={gameMode.id}
                    selected={mode === gameMode.id}
                    title={gameMode.name}
                    onClick={() => setMode(gameMode.id)}
                  />
                ))}
                {["Math Duel", "Code Battle"].map((name) => (
                  <ChoiceCard disabled key={name} title={name} />
                ))}
              </div>
            </section>

            {mode === "type-battle" && (
              <ChoiceGroup
                hint="How many challengers can enter this room?"
                label="Room capacity"
                options={ROOM_SIZES}
                renderLabel={(value) => `${value} players`}
                selected={size}
                onSelect={setSize}
                step="02 / Capacity"
              />
            )}
            <ChoiceGroup
              hint={
                mode === "cs-quiz"
                  ? "CS Quiz rounds use their existing question timer."
                  : "Choose how long each Type Battle match runs."
              }
              label="Match duration"
              options={TIMER_OPTIONS}
              renderLabel={(value) => `${value} seconds`}
              selected={timerSeconds}
              onSelect={setTimerSeconds}
              step={mode === "type-battle" ? "03 / Duration" : "02 / Duration"}
            />
          </div>

          {errorMessage && <ErrorMessage message={errorMessage} />}
          {actionErrorCode === "ALREADY_IN_ROOM" && room && (
            <Link
              className="create-current-room-link"
              to={`/room/${room.code}`}
            >
              Open your current room ({room.code})
              <span aria-hidden="true">↗</span>
            </Link>
          )}

          <div className="create-submit-row">
            <button
              className="create-submit-button"
              disabled={!connected || creating}
              onClick={createRoom}
              type="button"
            >
              <span>{creating ? "Creating arena..." : "Create room"}</span>
              {creating ? (
                <span aria-hidden="true" className="create-spinner" />
              ) : (
                <span aria-hidden="true" className="create-submit-arrow">
                  →
                </span>
              )}
            </button>
            {!connected && !connectionError && (
              <p aria-live="polite" className="create-connection-message">
                Connecting, the server may be waking up...
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function ChoiceCard({
  title,
  description,
  selected = false,
  disabled = false,
  onClick,
}: {
  title: string;
  description?: string;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      aria-pressed={selected}
      className={`create-mode-card arena-choice-card w-full rounded-xl border p-4 text-left ${
        selected
          ? "border-cyan-300 bg-cyan-300/10 text-white"
          : "border-slate-800 bg-slate-900 text-slate-500"
      } ${disabled ? "opacity-50" : ""}`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <span className="create-mode-title">{title}</span>
      {description && (
        <span className="create-mode-description">{description}</span>
      )}
      {disabled && <span className="create-mode-status">Coming soon</span>}
      {!disabled && (
        <span aria-hidden="true" className="create-mode-check">
          {selected ? "✓" : "+"}
        </span>
      )}
    </button>
  );
}

function ChoiceGroup<T extends number>({
  label,
  options,
  selected,
  onSelect,
  renderLabel,
  hint,
  step,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (value: T) => void;
  renderLabel: (value: T) => string;
  hint?: string;
  step?: string;
}) {
  return (
    <fieldset className="create-setting-group">
      <legend className="create-group-heading create-choice-legend">
        <div>
          {step && <p className="create-step-label">{step}</p>}
          <span className="create-group-title">{label}</span>
          {hint && <p className="create-setting-hint">{hint}</p>}
        </div>
        <span aria-hidden="true" className="create-group-index">
          {selected}
        </span>
      </legend>
      <div className="create-choice-row">
        {options.map((option) => (
          <button
            aria-pressed={selected === option}
            className={`create-choice-option arena-choice-option rounded-xl border px-4 py-3 text-sm font-medium ${
              selected === option
                ? "border-cyan-300 bg-cyan-300/10 text-cyan-200"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
            key={option}
            onClick={() => onSelect(option)}
            type="button"
          >
            <span>{renderLabel(option)}</span>
            {selected === option && (
              <span aria-hidden="true" className="create-choice-mark">
                ✓
              </span>
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <p
      aria-live="polite"
      className="create-error arena-feedback--error mt-5 rounded-xl border border-rose-900 bg-rose-950/70 px-4 py-3 text-sm text-rose-200"
      role="alert"
    >
      {message}
    </p>
  );
}
