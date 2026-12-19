import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { roomJoinSchema, SOCKET_EVENTS } from "@leap/shared";
import { useSocket } from "../socket/SocketProvider.js";

export function JoinRoomPage() {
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
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [formError, setFormError] = useState("");
  const [formErrorCode, setFormErrorCode] = useState<string | null>(null);

  useEffect(() => {
    if (!connected && joining) {
      setJoining(false);
      setFormError("Connection lost. Please try joining the room again.");
    }
  }, [connected, joining]);

  function joinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = roomJoinSchema.safeParse({ code });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? "Enter a valid room code.",
      );
      return;
    }
    if (!socket || !connected || joining) {
      setFormError(
        connectionError ?? "Connecting, the server may be waking up...",
      );
      return;
    }

    clearSocketError();
    setFormError("");
    setFormErrorCode(null);
    setJoining(true);
    socket.emit(
      SOCKET_EVENTS.roomJoin,
      { code: parsed.data.code },
      (result) => {
        setJoining(false);
        if (!result.ok) {
          setFormError(result.message);
          setFormErrorCode(result.code);
          return;
        }
        acceptRoomSnapshot(result.snapshot);
        requestRoomNavigation(result.snapshot.code);
      },
    );
  }

  const errorMessage = formError || socketError?.message || connectionError;

  return (
    <main className="mx-auto min-h-screen max-w-xl px-5 pb-12 pt-28 sm:px-10">
      <Link
        className="text-sm font-medium text-cyan-300 hover:text-cyan-200"
        to="/"
      >
        Back home
      </Link>
      <p className="mt-8 text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
        Join a room
      </p>
      <h1 className="mt-3 text-3xl font-bold text-white">Enter invite code</h1>
      <p className="mt-2 text-slate-400">
        Ask the host for their 6-character code.
      </p>
      <form className="mt-8" onSubmit={joinRoom}>
        <label
          className="block text-sm font-medium text-slate-300"
          htmlFor="room-code"
        >
          Room code
        </label>
        <input
          autoComplete="off"
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-4 text-center font-mono text-2xl font-bold uppercase tracking-[0.35em] text-white outline-none focus:border-cyan-300"
          id="room-code"
          maxLength={6}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase());
            setFormError("");
          }}
          placeholder="ABC234"
          required
          value={code}
        />
        {errorMessage && (
          <p className="mt-4 rounded-xl border border-rose-900 bg-rose-950/70 px-4 py-3 text-sm text-rose-200">
            {errorMessage}
          </p>
        )}
        {formErrorCode === "ALREADY_IN_ROOM" && room && (
          <Link
            className="mt-4 inline-block font-semibold text-cyan-300 hover:text-cyan-200"
            to={`/room/${room.code}`}
          >
            Open your current room ({room.code})
          </Link>
        )}
        {socketError &&
          ["ROOM_NOT_FOUND", "ROOM_FULL", "ROOM_STARTED", "BANNED"].includes(
            socketError.code,
          ) && (
            <Link
              className="mt-4 inline-block font-semibold text-cyan-300 hover:text-cyan-200"
              to="/"
            >
              Back home
            </Link>
          )}
        <button
          className="mt-5 w-full rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!connected || joining}
          type="submit"
        >
          {joining ? "Joining..." : "Join room"}
        </button>
      </form>
    </main>
  );
}
