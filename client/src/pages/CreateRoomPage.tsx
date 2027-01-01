import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  GAME_MODES,
  ROOM_SIZES,
  SOCKET_EVENTS,
  TIMER_OPTIONS,
  type GameMode,
  type RoomCreatePayload,
} from "@leap/shared";
import { ArrowLeft, ArrowRight, Check, Clock, Users } from "lucide-react";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import { useGlobalLoading } from "../components/GlobalLoader.js";
import "./CreateRoomPage.css";

const MODE_CARDS = [
  {
    id: "cs-quiz",
    title: "CS Quiz",
    image: "/LEAP_ASSETS/images/button-bg/cs_battle_button_bg.png",
    imagePosition: "center 32%",
  },
  {
    id: "type-battle",
    title: "Type Battle",
    image: "/LEAP_ASSETS/images/button-bg/type_battle_button_bg.png",
    imagePosition: "center 70%",
  },
  {
    id: "geek-code",
    title: "Geek Code",
    image: "/LEAP_ASSETS/images/button-bg/code_battle_button_bg.png",
    imagePosition: "center 52%",
  },
  {
    id: "math-duel",
    title: "Math Duel",
    image: "/LEAP_ASSETS/images/button-bg/math_duel_button_bg.png",
    imagePosition: "center 52%",
  },
] as const;

export function CreateRoomPage() {
  const beginGlobalLoading = useGlobalLoading();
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
  const [mode, setMode] = useState<GameMode>(
    GAME_MODES.find((mode) => mode.id === searchParams.get("mode"))?.id ??
      "type-battle",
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
    const finishGlobalLoading = beginGlobalLoading();
    const options: RoomCreatePayload =
      mode === "cs-quiz"
        ? { mode, size, timerSeconds: null }
        : mode === "math-duel"
          ? { mode, size: 2, timerSeconds }
          : { mode, size, timerSeconds };
    try {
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
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "Could not create the room.",
      );
    } finally {
      setCreating(false);
      finishGlobalLoading();
    }
  }

  const errorMessage = actionError || socketError?.message || connectionError;

  return (
    <main className="arena-page create-page">
      <div aria-hidden="true" className="create-background-grid" />
      <div aria-hidden="true" className="create-background-glow" />

      <div className="create-layout">
        <section aria-labelledby="create-page-title" className="create-config">
          <div className="create-topbar">
            <Link className="create-back-link" to="/">
              <ArrowLeft aria-hidden="true" size={16} />
              Back to Arenas
            </Link>
            <span aria-label="LEAP" className="create-wordmark">
              LEAP
            </span>
          </div>

          <header className="create-intro">
            <div className="create-intro-badge">
              <span aria-hidden="true" />
              <span>Room Configuration</span>
            </div>
            <h1 id="create-page-title">Create Room</h1>
            <p>Configure your arena parameters and invite competitors.</p>
          </header>

          <form
            className="create-form-panel"
            onSubmit={(event) => {
              event.preventDefault();
              void createRoom();
            }}
          >
            <section
              aria-labelledby="create-mode-title"
              className="create-mode-section"
            >
              <h2 className="create-field-label" id="create-mode-title">
                Arena Mode
              </h2>
              <div className="create-mode-grid">
                {MODE_CARDS.map((card) => {
                  const supportedMode = GAME_MODES.find(
                    (gameMode) => gameMode.id === card.id,
                  );
                  const selected = Boolean(
                    supportedMode && mode === supportedMode.id,
                  );

                  return (
                    <ModeCard
                      disabled={!supportedMode}
                      image={card.image}
                      imagePosition={card.imagePosition}
                      key={card.id}
                      selected={selected}
                      title={supportedMode?.name ?? card.title}
                      onClick={() => {
                        if (supportedMode) setMode(supportedMode.id);
                      }}
                    />
                  );
                })}
              </div>
            </section>

            <div className="create-room-options">
              <ChoiceGroup
                disabled={mode === "math-duel"}
                icon={<Users aria-hidden="true" size={15} />}
                label={
                  mode === "math-duel"
                    ? "Max Players (Math Duel is 1v1)"
                    : "Max Players"
                }
                options={ROOM_SIZES}
                renderLabel={(value) => String(value)}
                selected={mode === "math-duel" ? 2 : size}
                onSelect={setSize}
              />
              <ChoiceGroup
                disabled={mode === "cs-quiz"}
                icon={<Clock aria-hidden="true" size={15} />}
                label="Duration"
                options={TIMER_OPTIONS}
                renderLabel={(value) => `${value}s`}
                selected={timerSeconds}
                onSelect={setTimerSeconds}
              />
            </div>

            {errorMessage && <ErrorMessage message={errorMessage} />}
            {actionErrorCode === "ALREADY_IN_ROOM" && room && (
              <Link
                className="create-current-room-link"
                to={`/room/${room.code}`}
              >
                Open your current room ({room.code})
                <ArrowRight aria-hidden="true" size={14} />
              </Link>
            )}

            <div className="create-submit-row">
              <button
                className="create-submit-button"
                disabled={!connected || creating}
                type="submit"
              >
                <span>{creating ? "Creating arena..." : "Create room"}</span>
                {creating ? (
                  <span aria-hidden="true" className="create-spinner" />
                ) : null}
              </button>
              {!connected && !connectionError && (
                <p aria-live="polite" className="create-connection-message">
                  Connecting, the server may be waking up...
                </p>
              )}
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}

function ModeCard({
  title,
  image,
  imagePosition,
  selected,
  disabled,
  onClick,
}: {
  title: string;
  image: string;
  imagePosition: string;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={selected}
      className="create-mode-card"
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <span
        aria-hidden="true"
        className={`create-mode-image ${selected ? "is-selected" : ""}`}
        style={{
          backgroundImage: `url("${image}")`,
          backgroundPosition: imagePosition,
        }}
      />
      <span className="create-mode-title">{title}</span>
      {disabled ? (
        <span className="create-mode-status">Coming Soon</span>
      ) : selected ? (
        <Check aria-hidden="true" className="create-mode-check" size={17} />
      ) : null}
    </button>
  );
}

function ChoiceGroup<T extends number>({
  label,
  options,
  selected,
  disabled = false,
  onSelect,
  renderLabel,
  icon,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  disabled?: boolean;
  onSelect: (value: T) => void;
  renderLabel: (value: T) => string;
  icon: ReactNode;
}) {
  return (
    <fieldset className="create-choice-group">
      <legend className="create-field-label">
        {icon}
        {label}
      </legend>
      <div className="create-choice-row">
        {options.map((option) => (
          <button
            aria-pressed={selected === option}
            className="create-choice-option"
            disabled={disabled}
            key={option}
            onClick={() => onSelect(option)}
            type="button"
          >
            {renderLabel(option)}
            {selected === option && (
              <Check
                aria-hidden="true"
                className="create-choice-mark"
                size={14}
              />
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <p aria-live="polite" className="create-error" role="alert">
      {message}
    </p>
  );
}
