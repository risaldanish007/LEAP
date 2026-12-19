import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  GAME_MODES,
  ROOM_SIZES,
  SOCKET_EVENTS,
  TIMER_OPTIONS,
} from "@leap/shared";
import { useSocket } from "../socket/SocketProvider.js";

export function CreateRoomPage() {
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

  function createRoom() {
    if (!socket || !connected) return;
    clearSocketError();
    setActionError("");
    setActionErrorCode(null);
    setCreating(true);
    const options =
      mode === "cs-quiz"
        ? { mode, size, timerSeconds: null }
        : { mode, size, timerSeconds };
    socket.emit(SOCKET_EVENTS.roomCreate, options, (result) => {
      setCreating(false);
      if (!result.ok) {
        setActionError(result.message);
        setActionErrorCode(result.code);
        return;
      }
      acceptRoomSnapshot(result.snapshot);
      requestRoomNavigation(result.code);
    });
  }

  const errorMessage = actionError || socketError?.message || connectionError;

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 pb-12 pt-28 sm:px-10">
      <Link
        className="text-sm font-medium text-cyan-300 hover:text-cyan-200"
        to="/"
      >
        Back home
      </Link>
      <p className="mt-8 text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
        New room
      </p>
      <h1 className="mt-3 text-3xl font-bold text-white">Create a room</h1>

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-slate-300">Game mode</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {GAME_MODES.map((gameMode) => (
            <ChoiceCard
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
          className="mt-8"
          label="Room size"
          options={ROOM_SIZES}
          renderLabel={(value) => `${value} players`}
          selected={size}
          onSelect={setSize}
        />
      )}
      <ChoiceGroup
        className="mt-8"
        label="Timer"
        options={TIMER_OPTIONS}
        renderLabel={(value) => `${value} seconds`}
        selected={timerSeconds}
        onSelect={setTimerSeconds}
      />

      {errorMessage && <ErrorMessage message={errorMessage} />}
      {actionErrorCode === "ALREADY_IN_ROOM" && room && (
        <Link
          className="mt-4 inline-block font-semibold text-cyan-300"
          to={`/room/${room.code}`}
        >
          Open your current room ({room.code})
        </Link>
      )}
      <button
        className="mt-8 rounded-xl bg-cyan-300 px-6 py-3 font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={!connected || creating}
        onClick={createRoom}
        type="button"
      >
        {creating ? "Creating room..." : "Create room"}
      </button>
      {!connected && !connectionError && (
        <p className="mt-3 text-sm text-slate-400">
          Connecting, the server may be waking up...
        </p>
      )}
    </main>
  );
}

function ChoiceCard({
  title,
  selected = false,
  disabled = false,
  onClick,
}: {
  title: string;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      aria-pressed={selected}
      className={`w-full rounded-xl border p-4 text-left ${
        selected
          ? "border-cyan-300 bg-cyan-300/10 text-white"
          : "border-slate-800 bg-slate-900 text-slate-500"
      } ${disabled ? "opacity-50" : ""}`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <span className="font-semibold">{title}</span>
      {disabled && <span className="ml-2 text-xs">Coming soon</span>}
    </button>
  );
}

function ChoiceGroup<T extends number>({
  label,
  options,
  selected,
  onSelect,
  renderLabel,
  className,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (value: T) => void;
  renderLabel: (value: T) => string;
  className?: string;
}) {
  return (
    <fieldset className={className}>
      <legend className="text-sm font-semibold text-slate-300">{label}</legend>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            aria-pressed={selected === option}
            className={`rounded-xl border px-4 py-3 text-sm font-medium ${
              selected === option
                ? "border-cyan-300 bg-cyan-300/10 text-cyan-200"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
            key={option}
            onClick={() => onSelect(option)}
            type="button"
          >
            {renderLabel(option)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <p className="mt-5 rounded-xl border border-rose-900 bg-rose-950/70 px-4 py-3 text-sm text-rose-200">
      {message}
    </p>
  );
}
