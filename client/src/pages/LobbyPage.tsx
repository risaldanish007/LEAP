import { useEffect, useRef, useState, type ReactNode } from "react";
import { Crown, Copy } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { roomJoinSchema, SOCKET_EVENTS } from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";

export function LobbyPage() {
  const { code: rawCode = "" } = useParams();
  const { session } = useAuth();
  const {
    socket,
    room,
    socketError,
    connectionError,
    connected,
    clearSocketError,
    acceptRoomSnapshot,
  } = useSocket();
  const requestedCode = useRef<string | null>(null);
  const [copiedMessage, setCopiedMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [kickingUserId, setKickingUserId] = useState<string | null>(null);
  const parsedCode = roomJoinSchema.safeParse({ code: rawCode });
  const roomCode = parsedCode.success ? parsedCode.data.code : "";
  const activeRoom = room?.code === roomCode ? room : null;
  const isEnded = !roomCode || socketError?.code === "ROOM_NOT_FOUND";

  useEffect(() => {
    requestedCode.current = null;
    setActionError("");
    clearSocketError();
  }, [roomCode, clearSocketError]);

  useEffect(() => {
    if (connected) return;
    if (leaving || starting || kickingUserId) {
      setActionError("Connection lost. Please try that room action again.");
      setLeaving(false);
      setStarting(false);
      setKickingUserId(null);
    }
  }, [connected, leaving, starting, kickingUserId]);

  useEffect(() => {
    if (!roomCode || !connected || !socket || activeRoom) return;
    if (requestedCode.current === roomCode || socketError) return;

    requestedCode.current = roomCode;
    socket.emit(SOCKET_EVENTS.roomJoin, { code: roomCode }, (result) => {
      if (!result.ok) {
        setActionError(result.message);
        return;
      }
      acceptRoomSnapshot(result.snapshot);
    });
  }, [
    roomCode,
    connected,
    socket,
    activeRoom,
    socketError,
    acceptRoomSnapshot,
  ]);

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedMessage(`${label} copied.`);
    } catch {
      setCopiedMessage("Could not copy. Select and copy the text instead.");
    }
  }

  function leaveRoom() {
    if (!socket || !activeRoom || leaving) return;
    setActionError("");
    setLeaving(true);
    socket.emit(SOCKET_EVENTS.roomLeave, {}, (result) => {
      setLeaving(false);
      if (!result.ok) setActionError(result.message);
    });
  }

  function startRoom() {
    if (!socket || !activeRoom || starting || startReason) return;
    clearSocketError();
    setActionError("");
    setStarting(true);
    socket.emit(SOCKET_EVENTS.roomStart, {}, (result) => {
      setStarting(false);
      if (!result.ok) {
        setActionError(result.message);
        return;
      }
      acceptRoomSnapshot(result.snapshot);
    });
  }

  if (isEnded) {
    return (
      <RoomMessage
        title="Room ended"
        message="This invite code is no longer active."
      />
    );
  }

  if (!activeRoom) {
    if (actionError) {
      return <RoomMessage title="Could not join room" message={actionError} />;
    }
    if (socketError && socketError.code !== "ROOM_NOT_FOUND") {
      return (
        <RoomMessage
          title="Could not join room"
          message={socketError.message}
        />
      );
    }
    return (
      <RoomMessage
        title="Joining room"
        message={connectionError ?? "Connecting to the room..."}
      />
    );
  }

  const isHost = activeRoom.hostId === session?.user.id;
  const inviteLink = `${window.location.origin}/room/${activeRoom.code}`;
  const startReason =
    activeRoom.players.length < 2
      ? "Need at least 2 players to start."
      : activeRoom.players.some((player) => !player.connected)
        ? "Wait for reconnecting players before starting."
        : null;

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 pb-12 pt-28 sm:px-10">
      <Link
        className="text-sm font-medium text-cyan-300 hover:text-cyan-200"
        to="/"
      >
        Home
      </Link>
      <div className="mt-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
            Lobby
          </p>
          <h1 className="mt-2 text-3xl font-bold text-white">
            Room {activeRoom.code}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyButton onClick={() => void copyValue(activeRoom.code, "Code")}>
            <Copy aria-hidden="true" className="size-4" />
            Copy code
          </CopyButton>
          <CopyButton onClick={() => void copyValue(inviteLink, "Invite link")}>
            <Copy aria-hidden="true" className="size-4" />
            Copy invite link
          </CopyButton>
        </div>
      </div>

      {copiedMessage && (
        <p aria-live="polite" className="mt-3 text-sm text-cyan-200">
          {copiedMessage}
        </p>
      )}

      {activeRoom.notice && (
        <p
          aria-live="polite"
          className="mt-4 rounded-xl border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-100"
        >
          {activeRoom.notice}
        </p>
      )}

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-white">
          Players{" "}
          <span className="text-slate-400">
            ({activeRoom.players.length}/{activeRoom.size})
          </span>
        </h2>
        <ul className="mt-4 divide-y divide-slate-800">
          {activeRoom.players.map((player) => (
            <li
              className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0"
              key={player.userId}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="truncate font-semibold text-white">
                  {player.username}
                </span>
                {player.isHost && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/10 px-2 py-1 text-xs text-amber-200">
                    <Crown aria-hidden="true" className="size-3.5" /> Host
                  </span>
                )}
                {!player.connected && (
                  <span className="rounded-full bg-amber-400/10 px-2 py-1 text-xs text-amber-200">
                    Reconnecting
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-400">
                Level {player.level} <span className="px-1">|</span>{" "}
                {player.domain}
              </p>
              {isHost && activeRoom.status === "lobby" && !player.isHost && (
                <button
                  className="rounded-lg border border-rose-800 px-3 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-950/60"
                  disabled={kickingUserId !== null}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Remove ${player.username} from this room?`,
                      )
                    ) {
                      if (!socket || kickingUserId) return;
                      setActionError("");
                      setKickingUserId(player.userId);
                      socket.emit(
                        SOCKET_EVENTS.roomKick,
                        { userId: player.userId },
                        (result) => {
                          setKickingUserId(null);
                          if (!result.ok) {
                            setActionError(result.message);
                            return;
                          }
                          acceptRoomSnapshot(result.snapshot);
                        },
                      );
                    }
                  }}
                  type="button"
                >
                  {kickingUserId === player.userId ? "Removing..." : "Kick"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-5 grid gap-3 sm:grid-cols-3">
        <RoomSetting
          label="Mode"
          value={
            activeRoom.mode === "type-battle" ? "Type Battle" : activeRoom.mode
          }
        />
        <RoomSetting label="Room size" value={`${activeRoom.size} players`} />
        <RoomSetting
          label="Timer"
          value={`${activeRoom.timerSeconds} seconds`}
        />
      </section>

      {(actionError || socketError) && (
        <p
          aria-live="polite"
          className="mt-5 rounded-xl border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-100"
        >
          {actionError || socketError?.message}
        </p>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        {isHost && (
          <button
            className="rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={Boolean(startReason) || starting}
            onClick={startRoom}
            type="button"
          >
            {starting ? "Starting..." : "Start"}
          </button>
        )}
        {isHost && startReason && (
          <p className="text-sm text-amber-200" role="status">
            {startReason}
          </p>
        )}
        <button
          className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 font-semibold text-slate-200 transition hover:border-slate-500"
          onClick={leaveRoom}
          disabled={leaving}
          type="button"
        >
          {leaving ? "Leaving..." : "Leave room"}
        </button>
      </div>
    </main>
  );
}

function CopyButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 hover:border-slate-500"
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function RoomSetting({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <p className="text-xs uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-2 font-semibold text-white">{value}</p>
    </div>
  );
}

function RoomMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center px-5 pb-12 pt-24 sm:px-10">
      <h1 className="text-3xl font-bold text-white">{title}</h1>
      <p className="mt-3 text-slate-400">{message}</p>
      <Link
        className="mt-6 font-semibold text-cyan-300 hover:text-cyan-200"
        to="/"
      >
        Back home
      </Link>
    </main>
  );
}
