import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound } from "lucide-react";
import { Link } from "react-router-dom";
import { roomJoinSchema, SOCKET_EVENTS } from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import { useGlobalLoading } from "../components/GlobalLoader.js";
import "./JoinRoomPage.css";

export function JoinRoomPage() {
  const beginGlobalLoading = useGlobalLoading();
  const { session } = useAuth();
  const {
    socket,
    room,
    socketError,
    connectionError,
    connected,
    clearSocketError,
    requestRoomNavigation,
    acceptRoomSnapshot,
    acceptJoinedRoomSnapshot,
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

  useEffect(() => {
    const parsed = roomJoinSchema.safeParse({ code });
    if (parsed.success && room?.code === parsed.data.code) {
      requestRoomNavigation(room.code);
    }
  }, [code, room, requestRoomNavigation]);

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
    const finishGlobalLoading = beginGlobalLoading();
    void runRoomAction(
      socket,
      (timeoutMs) =>
        socket
          .timeout(timeoutMs)
          .emitWithAck(SOCKET_EVENTS.roomJoin, { code: parsed.data.code }),
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
      {
        type: "join",
        userId: session?.user.id ?? "",
        code: parsed.data.code,
      },
    )
      .then((outcome) => {
        if (outcome.kind === "unknown") {
          if (outcome.snapshot) acceptRoomSnapshot(outcome.snapshot);
          setFormError(outcome.message);
          return;
        }
        if (outcome.kind === "recovered") {
          acceptJoinedRoomSnapshot(outcome.snapshot);
          requestRoomNavigation(outcome.snapshot.code);
          return;
        }
        if (!outcome.result.ok) {
          setFormError(outcome.result.message);
          setFormErrorCode(outcome.result.code);
          return;
        }
        acceptJoinedRoomSnapshot(outcome.result.snapshot);
        requestRoomNavigation(outcome.result.snapshot.code);
      })
      .catch((cause: unknown) => {
        setFormError(
          cause instanceof Error ? cause.message : "Could not join the room.",
        );
      })
      .finally(() => {
        setJoining(false);
        finishGlobalLoading();
      });
  }

  const errorMessage = formError || socketError?.message || connectionError;

  return (
    <div className="room-join-reference relative flex min-h-screen flex-col bg-[#08080a] px-6 py-6 text-zinc-100 sm:px-10">
      {/* Subtle architectural grid, travelling light wave & ambient glow */}
      <div
        aria-hidden="true"
        className="room-join-grid pointer-events-none fixed inset-0 z-0 opacity-70"
      />
      <div
        aria-hidden="true"
        className="room-join-wave pointer-events-none fixed inset-0 z-0 opacity-75"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_55%_35%_at_50%_0%,rgba(190,242,100,0.06),transparent_70%)]"
      />

      <div className="relative z-10 mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
        {/* Top bar: Back Navigation & LEAP Branding */}
        <div className="mb-4 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.16em] text-zinc-400 uppercase transition-colors hover:text-[#bef264]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Arenas
          </Link>

          <span
            style={{
              fontFamily: '"Planet Kosmos", sans-serif',
              textShadow: "0 8px 28px rgba(0, 0, 0, 0.85)",
            }}
            className="select-none text-2xl leading-[1.25] font-normal tracking-[0.04em] text-zinc-100 sm:text-3xl"
          >
            LEAP
          </span>
        </div>

        {/* Page Header */}
        <header className="mb-5 space-y-1.5">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">
            JOIN ROOM
          </h1>
          <p className="text-sm text-zinc-400">
            Enter a room code to join an existing arena.
          </p>
        </header>

        {/* Form Card */}
        <form
          onSubmit={joinRoom}
          className="flex min-h-0 flex-1 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0e0e11]/90 p-5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.85)] backdrop-blur-md sm:p-7"
        >
          <div className="my-auto space-y-3">
            <label
              htmlFor="room-code"
              className="flex items-center gap-1.5 font-mono text-xs tracking-[0.14em] text-zinc-400 uppercase"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Room code
            </label>
            <input
              id="room-code"
              type="text"
              maxLength={6}
              value={code}
              onChange={(e) => {
                setCode(
                  e.target.value.replace(/\s/g, "").toUpperCase().slice(0, 6),
                );
                setFormError("");
              }}
              placeholder="ABC234"
              required
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={Boolean(errorMessage)}
              className={`w-full rounded-xl border bg-[#08080a] px-4 py-4 text-center font-mono text-xl tracking-[0.25em] text-zinc-100 uppercase placeholder:text-zinc-700 focus:outline-none focus:ring-1 ${
                errorMessage
                  ? "border-red-400/60 focus:border-red-400 focus:ring-red-400/40"
                  : "border-white/[0.1] focus:border-[#bef264]/60 focus:ring-[#bef264]/40"
              }`}
            />
            {errorMessage ? (
              <p
                role="alert"
                className="text-center font-mono text-xs text-red-400"
              >
                {errorMessage}
              </p>
            ) : (
              <p className="text-center font-mono text-xs text-zinc-500">
                Ask the host for their arena invite code
              </p>
            )}
          </div>

          {formErrorCode === "ALREADY_IN_ROOM" && room && (
            <Link className="room-join-context-link" to={`/room/${room.code}`}>
              Open your current room <span aria-hidden="true">↗</span>
            </Link>
          )}
          {socketError &&
            ["ROOM_NOT_FOUND", "ROOM_FULL", "ROOM_STARTED", "BANNED"].includes(
              socketError.code,
            ) && (
              <Link className="room-join-context-link" to="/">
                Back to Arena <span aria-hidden="true">↗</span>
              </Link>
            )}

          {/* Submit */}
          <div className="pt-1">
            <button
              type="submit"
              aria-label={joining ? "Joining arena..." : "Join Room"}
              disabled={!connected || joining}
              className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-[#bef264]/35 bg-transparent px-6 font-mono text-xs font-semibold tracking-[0.18em] uppercase shadow-[0_0_24px_rgba(190,242,100,0.12)] transition-all duration-200 hover:scale-[1.01] hover:border-[#bef264]/60 active:scale-[0.99]"
            >
              <span className="room-join-blaze">
                {joining ? "Joining arena..." : "JOIN ARENA"}
              </span>
            </button>
          </div>
          {!connected && !connectionError && (
            <p aria-live="polite" className="room-join-connection">
              Connecting to the arena...
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
