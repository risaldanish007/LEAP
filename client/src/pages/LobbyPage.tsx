import { useEffect, useRef, useState, type ReactNode } from "react";
import { Crown, Copy } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { roomJoinSchema, SOCKET_EVENTS } from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import "./LobbyPage.css";

export function LobbyPage() {
  const { code: rawCode = "" } = useParams();
  const { session } = useAuth();
  const {
    socket,
    room,
    roomStore,
    socketError,
    connectionError,
    connected,
    clearSocketError,
    acceptRoomSnapshot,
    acceptJoinedRoomSnapshot,
    markRoomEnded,
    leaveRoom: requestRoomLeave,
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
    if (roomStore.kind === "ended" && roomStore.code === roomCode) return;
    if (requestedCode.current === roomCode || socketError) return;

    requestedCode.current = roomCode;
    void runRoomAction(
      socket,
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomJoin, {
          code: roomCode,
        }),
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
      { type: "join", userId: session?.user.id ?? "", code: roomCode },
    ).then((outcome) => {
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
    });
  }, [
    roomCode,
    connected,
    socket,
    activeRoom,
    roomStore,
    socketError,
    acceptRoomSnapshot,
    acceptJoinedRoomSnapshot,
    markRoomEnded,
    session?.user.id,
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

  async function startRoom() {
    if (!socket || !activeRoom || starting || startReason) return;
    clearSocketError();
    setActionError("");
    setStarting(true);
    const outcome = await runRoomAction(
      socket,
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomStart, {}),
      (timeoutMs) =>
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
      {
        type: "start",
        userId: session?.user.id ?? "",
        roomId: activeRoom.roomId,
      },
    );
    setStarting(false);
    if (outcome.kind === "unknown") {
      if (outcome.snapshot) acceptRoomSnapshot(outcome.snapshot);
      setActionError(outcome.message);
    } else if (outcome.kind === "recovered") {
      acceptRoomSnapshot(outcome.snapshot);
    } else if (!outcome.result.ok) setActionError(outcome.result.message);
    else acceptRoomSnapshot(outcome.result.snapshot);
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
    <main className="arena-page lobby-page">
      <Link
        className="text-sm font-medium text-cyan-300 hover:text-cyan-200"
        to="/"
      >
        Home
      </Link>
      <header className="arena-room-header mt-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="arena-eyebrow text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
            <span aria-hidden="true" className="arena-status-led" />
            Pre-match lobby
          </p>
          <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">
            Room <span className="arena-room-code">{activeRoom.code}</span>
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {startReason ??
              "All challengers are connected. The match can begin."}
          </p>
        </div>
        <div className="lobby-header-actions flex flex-wrap gap-2">
          <div
            className={`lobby-live-state ${connected ? "is-live" : "is-reconnecting"}`}
            role="status"
          >
            <span aria-hidden="true" />
            {connected ? "Live" : "Reconnecting"}
          </div>
          <div
            aria-label={`${activeRoom.players.length} of ${activeRoom.size} players`}
            className="lobby-header-count"
          >
            <span>{String(activeRoom.players.length).padStart(2, "0")}</span>
            <span aria-hidden="true">/</span>
            <span>{String(activeRoom.size).padStart(2, "0")}</span>
          </div>
          <CopyButton onClick={() => void copyValue(activeRoom.code, "Code")}>
            <Copy aria-hidden="true" className="size-4" />
            Copy code
          </CopyButton>
          <CopyButton onClick={() => void copyValue(inviteLink, "Invite link")}>
            <Copy aria-hidden="true" className="size-4" />
            Copy invite link
          </CopyButton>
        </div>
      </header>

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

      <section className="lobby-arena-panel arena-panel mt-8 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <p className="arena-micro-label">Arena roster</p>
            <h2 className="mt-1 text-lg font-semibold text-white">
              Players{" "}
              <span className="text-slate-400">/ {activeRoom.size}</span>
            </h2>
          </div>
          <p className="arena-waiting-label" role="status">
            <span aria-hidden="true" className="arena-status-led" />
            {startReason ? "Waiting for players" : "Ready to start"}
            <span className="arena-count">
              {String(activeRoom.players.length).padStart(2, "0")} /{" "}
              {String(activeRoom.size).padStart(2, "0")}
            </span>
          </p>
        </div>
        <ul className="arena-player-grid mt-4">
          {activeRoom.players.map((player, index) => (
            <li
              className={`lobby-player-card arena-player-slot ${player.userId === session?.user.id ? "arena-player-slot--self" : ""}`}
              key={player.userId}
            >
              <span aria-hidden="true" className="lobby-player-number">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="arena-player-primary">
                <span aria-hidden="true" className="arena-player-avatar">
                  {player.username.slice(0, 1).toUpperCase()}
                </span>
                <div className="lobby-player-copy min-w-0">
                  <div className="lobby-player-name-row flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="lobby-player-name truncate font-semibold text-white">
                      {player.username}
                    </span>
                    {player.userId === session?.user.id && (
                      <span className="lobby-player-you">You</span>
                    )}
                    {player.isHost && (
                      <span className="lobby-host-label arena-player-tag arena-player-tag--host">
                        <Crown aria-hidden="true" className="size-3" /> Host
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Level {player.level} <span aria-hidden="true">·</span>{" "}
                    {player.domain}
                  </p>
                </div>
              </div>
              <div className="lobby-player-actions arena-player-state">
                <span
                  aria-label={player.connected ? "Connected" : "Reconnecting"}
                  className={`lobby-player-connection arena-connection-dot ${player.connected ? "is-connected" : "is-reconnecting"}`}
                  role="img"
                />
                <span className="text-xs text-slate-400">
                  {player.connected ? "Connected" : "Reconnecting"}
                </span>
                {isHost && activeRoom.status === "lobby" && !player.isHost && (
                  <button
                    className="arena-quiet-button rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500"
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
                        void runRoomAction(
                          socket,
                          (timeoutMs) =>
                            socket
                              .timeout(timeoutMs)
                              .emitWithAck(SOCKET_EVENTS.roomKick, {
                                userId: player.userId,
                              }),
                          (timeoutMs) =>
                            socket
                              .timeout(timeoutMs)
                              .emitWithAck(SOCKET_EVENTS.roomSync),
                          {
                            type: "kick",
                            userId: session?.user.id ?? "",
                            roomId: activeRoom.roomId,
                            targetUserId: player.userId,
                          },
                        ).then((outcome) => {
                          setKickingUserId(null);
                          if (outcome.kind === "unknown") {
                            if (outcome.snapshot)
                              acceptRoomSnapshot(outcome.snapshot);
                            setActionError(outcome.message);
                          } else if (outcome.kind === "recovered") {
                            acceptRoomSnapshot(outcome.snapshot);
                          } else if (!outcome.result.ok) {
                            setActionError(outcome.result.message);
                          } else acceptRoomSnapshot(outcome.result.snapshot);
                        });
                      }
                    }}
                    type="button"
                  >
                    {kickingUserId === player.userId ? "Removing..." : "Remove"}
                  </button>
                )}
              </div>
            </li>
          ))}
          {Array.from({
            length: Math.max(0, activeRoom.size - activeRoom.players.length),
          }).map((_, index) => (
            <li
              aria-label="Open player slot"
              className="lobby-player-card lobby-player-card--empty arena-player-slot arena-player-slot--empty"
              key={`open-slot-${index}`}
            >
              <span aria-hidden="true" className="arena-empty-avatar">
                +
              </span>
              <div>
                <p className="arena-micro-label">Open slot</p>
                <p className="mt-1 text-sm text-slate-500">
                  Awaiting challenger
                </p>
              </div>
              <span className="arena-slot-index">
                {String(activeRoom.players.length + index + 1).padStart(2, "0")}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Room settings" className="lobby-room-facts">
        <p className="lobby-section-kicker">Match details / 02</p>
        <div className="lobby-facts-grid">
          <RoomSetting
            label="Mode"
            value={
              activeRoom.mode === "type-battle"
                ? "Type Battle"
                : activeRoom.mode
            }
          />
          <RoomSetting
            label="Capacity"
            value={`${activeRoom.players.length} / ${activeRoom.size} players`}
          />
          <RoomSetting
            label="Timer"
            value={
              activeRoom.timerSeconds === null
                ? "Per question"
                : `${activeRoom.timerSeconds} seconds`
            }
          />
          <RoomSetting
            label="Room status"
            value={
              activeRoom.players.length < activeRoom.size ? "Open" : "Full"
            }
          />
        </div>
      </section>

      {(actionError || socketError) && (
        <p
          aria-live="polite"
          className="arena-feedback--error mt-5 rounded-xl border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-100"
        >
          {actionError || socketError?.message}
        </p>
      )}

      <section aria-label="Room controls" className="lobby-controls mt-8">
        <div className="lobby-control-copy">
          <p className="arena-micro-label">Match controls / 02</p>
          {isHost ? (
            startReason ? (
              <p role="status">{startReason}</p>
            ) : (
              <p>
                All connected players are in. Start when your challengers are
                ready.
              </p>
            )
          ) : (
            <p>The host will start the match when the room is ready.</p>
          )}
        </div>
        <div className="lobby-control-actions">
          {isHost && (
            <button
              className="arena-primary-button rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={Boolean(startReason) || starting}
              onClick={startRoom}
              type="button"
            >
              {starting ? "Starting..." : "Start match"}
            </button>
          )}
          <button
            className="arena-quiet-button rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 font-semibold text-slate-200 transition hover:border-slate-500"
            onClick={leaveRoom}
            aria-busy={leaving}
            disabled={leaving}
            type="button"
          >
            {leaving ? "Leaving..." : "Leave room"}
          </button>
        </div>
      </section>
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
    <div className="arena-fact rounded-xl border border-slate-800 bg-slate-900 p-4">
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
