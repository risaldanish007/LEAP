import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Check,
  Clock,
  Copy,
  Crown,
  Gamepad2,
  LogOut,
  Play,
  ShieldCheck,
  UserX,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useParams } from "react-router-dom";
import { GAME_MODES, roomJoinSchema, SOCKET_EVENTS } from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import { useGlobalLoading } from "../components/GlobalLoader.js";
import "./LobbyPage.css";
import { ChangeGame } from "../components/ChangeGame.js";

export function LobbyPage() {
  const beginGlobalLoading = useGlobalLoading();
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
          cause instanceof Error ? cause.message : "Could not join room.",
        );
      })
      .finally(finishGlobalLoading);
  }, [
    roomCode,
    connected,
    socket,
    activeRoom,
    roomStore,
    socketError,
    beginGlobalLoading,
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
        socket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomStart, {
          expected: {
            roomId: activeRoom.roomId,
            version: activeRoom.version,
          },
        }),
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
  const startReason =
    activeRoom.players.length < 2
      ? "Need at least 2 players to start."
      : activeRoom.players.some((player) => !player.connected)
        ? "Wait for reconnecting players before starting."
        : null;

  const canStart = !startReason;
  const modeLabel =
    GAME_MODES.find((mode) => mode.id === activeRoom.mode)?.name ??
    activeRoom.mode;
  const readinessMessage = connected
    ? (startReason ?? "All players connected. Match is ready to begin.")
    : "Connection lost. Reconnecting to the room...";

  return (
    <main className="arena-page lobby-page">
      <div aria-hidden="true" className="lobby-background-grid" />
      <div aria-hidden="true" className="lobby-background-glow" />

      <div className="lobby-layout">
        <div className="lobby-topbar">
          <span aria-label="LEAP" className="lobby-wordmark">
            LEAP
          </span>
          <button
            aria-busy={leaving}
            className="lobby-leave-button"
            disabled={leaving}
            onClick={leaveRoom}
            type="button"
          >
            <LogOut aria-hidden="true" size={14} />
            {leaving ? "Leaving..." : "Leave room"}
          </button>
        </div>

        <header className="lobby-room-header pixel-box">
          <div className="lobby-room-code-block">
            <span className="lobby-label">Room Code</span>
            <div className="lobby-room-code-row">
              <h1
                aria-label={`Room ${activeRoom.code}`}
                className="lobby-room-code"
              >
                {activeRoom.code}
              </h1>
              <span className="lobby-player-count">
                {activeRoom.players.length} / {activeRoom.size} Players
              </span>
            </div>
          </div>
          <div className="lobby-room-actions">
            {isHost && activeRoom.status === "lobby" && (
              <ChangeGame
                room={activeRoom}
                disabled={leaving || starting || !!kickingUserId}
              />
            )}
            <button
              className={`lobby-copy-button ${copiedMessage === "Code copied." ? "is-copied" : ""}`}
              onClick={() => void copyValue(activeRoom.code, "Code")}
              type="button"
            >
              {copiedMessage === "Code copied." ? (
                <Check aria-hidden="true" size={15} />
              ) : (
                <Copy aria-hidden="true" size={15} />
              )}
              {copiedMessage === "Code copied." ? "Copied" : "Copy Room Code"}
            </button>
          </div>
        </header>

        <section aria-label="Match configuration" className="lobby-config-grid">
          <RoomSetting
            icon={<Gamepad2 aria-hidden="true" />}
            label="Game Mode"
            value={modeLabel}
          />
          <RoomSetting
            icon={<Users aria-hidden="true" />}
            label="Max Players"
            value={`${activeRoom.size} Players`}
          />
          <RoomSetting
            icon={<Clock aria-hidden="true" />}
            label="Match Duration"
            value={
              activeRoom.timerSeconds === null
                ? "Per question"
                : `${activeRoom.timerSeconds} seconds`
            }
          />
          <RoomSetting
            icon={<ShieldCheck aria-hidden="true" />}
            label="Room Status"
            value={
              activeRoom.players.length >= activeRoom.size ? "Full" : "Open"
            }
            isReady={canStart}
          />
        </section>

        {activeRoom.notice && (
          <p aria-live="polite" className="lobby-notice" role="status">
            {activeRoom.notice}
          </p>
        )}
        <section aria-label="Player roster" className="lobby-roster-panel">
          <div className="lobby-roster-statusbar">
            <div className="lobby-roster-status-copy">
              <span
                aria-hidden="true"
                className={`lobby-status-dot ${canStart && connected ? "is-ready" : "is-waiting"}`}
              />
              <span role="status">{readinessMessage}</span>
            </div>
            <span className="lobby-connected-count">
              <span>
                {String(activeRoom.players.length).padStart(2, "0")} /{" "}
                {String(activeRoom.size).padStart(2, "0")}
              </span>
              Connected
            </span>
          </div>

          <ul
            className={`lobby-player-grid ${activeRoom.size === 6 ? "has-six-slots" : ""}`}
          >
            {activeRoom.players.map((player, index) => {
              const isCurrentUser = player.userId === session?.user.id;

              return (
                <li
                  className={`lobby-player-card ${player.isHost ? "is-host" : ""} ${isCurrentUser ? "is-self" : ""} ${player.connected ? "" : "is-disconnected"}`}
                  key={player.userId}
                >
                  <span aria-hidden="true" className="lobby-player-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="lobby-player-main">
                    <span aria-hidden="true" className="lobby-player-avatar">
                      {player.username.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="lobby-player-copy">
                      <div className="lobby-player-name-row">
                        <span className="lobby-player-name">
                          {player.username}
                        </span>
                        {isCurrentUser && (
                          <span className="lobby-player-you">You</span>
                        )}
                        {player.isHost && (
                          <span className="lobby-host-label">
                            <Crown aria-hidden="true" /> Host
                          </span>
                        )}
                      </div>
                      <p>
                        Level {player.level} <span aria-hidden="true">·</span>{" "}
                        {player.domain}
                      </p>
                    </div>
                  </div>
                  <div className="lobby-player-actions">
                    <span
                      aria-label={
                        player.connected ? "Connected" : "Reconnecting"
                      }
                      className={`lobby-player-connection ${player.connected ? "is-connected" : "is-reconnecting"}`}
                      role="img"
                    />
                    <span className="lobby-player-connection-text">
                      {player.connected ? (
                        <Wifi aria-hidden="true" size={12} />
                      ) : (
                        <WifiOff aria-hidden="true" size={12} />
                      )}
                      {player.connected ? "Connected" : "Reconnecting"}
                    </span>
                    {isHost &&
                      activeRoom.status === "lobby" &&
                      !player.isHost && (
                        <RemovePlayerButton
                          username={player.username}
                          disabled={kickingUserId !== null}
                          removing={kickingUserId === player.userId}
                          onRemove={() => {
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
                              } else {
                                acceptRoomSnapshot(outcome.result.snapshot);
                              }
                            });
                          }}
                        />
                      )}
                  </div>
                </li>
              );
            })}
            {Array.from({
              length: Math.max(0, activeRoom.size - activeRoom.players.length),
            }).map((_, index) => (
              <li
                aria-label="Open player slot"
                className="lobby-player-card lobby-player-card--empty"
                key={`open-slot-${index}`}
              >
                <span aria-hidden="true" className="lobby-empty-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="lobby-empty-label">Waiting for player...</span>
                <span aria-hidden="true" className="lobby-player-number">
                  {String(activeRoom.players.length + index + 1).padStart(
                    2,
                    "0",
                  )}
                </span>
              </li>
            ))}
          </ul>

          {(actionError || socketError) && (
            <p aria-live="polite" className="lobby-error" role="alert">
              {actionError || socketError?.message}
            </p>
          )}

          <div className="lobby-control-area">
            <p className="lobby-control-message" role="status">
              {isHost && startReason ? (
                <span>{startReason}</span>
              ) : !connected ? (
                "Connection lost. Reconnecting to the room..."
              ) : isHost ? (
                "All connected players are in. Start the match when you're ready."
              ) : (
                "The host will start the match when the room is ready."
              )}
            </p>
            <fieldset className="lobby-start-fieldset" disabled={!isHost}>
              <button
                aria-busy={starting}
                className="lobby-start-button"
                disabled={Boolean(startReason) || starting}
                onClick={() => void startRoom()}
                type="button"
              >
                <Play aria-hidden="true" size={16} />
                {starting
                  ? "Starting..."
                  : isHost && canStart
                    ? "Start Match"
                    : isHost
                      ? `Waiting for Players (${activeRoom.players.length}/${activeRoom.size})`
                      : "Waiting for Host"}
              </button>
            </fieldset>
          </div>
        </section>
      </div>
    </main>
  );
}

function RemovePlayerButton({
  username,
  disabled,
  removing,
  onRemove,
}: {
  username: string;
  disabled: boolean;
  removing: boolean;
  onRemove: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  return (
    <>
      <button
        aria-label={`Remove ${username}`}
        aria-haspopup="dialog"
        className="lobby-remove-button"
        disabled={disabled}
        onClick={() => dialog.current?.showModal()}
        title={`Remove ${username}`}
        type="button"
      >
        {removing ? (
          "Removing..."
        ) : (
          <>
            <UserX aria-hidden="true" size={14} />
            Remove
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-message`}
        className="lobby-remove-dialog fixed inset-0 m-auto w-[min(24rem,90vw)] rounded-2xl border border-white/10 bg-[#101012] p-6 text-left text-zinc-100 shadow-2xl"
      >
        <h2 id={`${id}-title`} className="text-xl font-semibold">
          Remove player?
        </h2>
        <p
          id={`${id}-message`}
          className="mt-2 text-sm leading-relaxed text-zinc-300"
        >
          If you remove {username}, they won’t be able to rejoin this room.
        </p>
        <div className="mt-6 flex justify-end gap-3 text-sm font-medium">
          <button
            type="button"
            className="rounded-lg px-4 py-2 text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={disabled}
            className="rounded-lg border border-red-400/25 bg-red-400/10 px-4 py-2 text-red-300 transition-colors hover:bg-red-400/20"
            onClick={() => {
              if (!dialog.current?.open) return;
              dialog.current.close();
              onRemove();
            }}
          >
            Remove
          </button>
        </div>
      </dialog>
    </>
  );
}

function RoomSetting({
  icon,
  label,
  value,
  isReady = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  isReady?: boolean;
}) {
  return (
    <div className="lobby-config-card">
      <p className="lobby-config-label">
        {icon}
        {label}
      </p>
      <p className={`lobby-config-value ${isReady ? "is-ready" : ""}`}>
        {value}
      </p>
    </div>
  );
}

function RoomMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="arena-page lobby-page lobby-message-page">
      <div aria-hidden="true" className="lobby-background-grid" />
      <div aria-hidden="true" className="lobby-background-glow" />
      <div className="lobby-layout lobby-message-layout">
        <section className="lobby-message-card">
          <h1>{title}</h1>
          <p>{message}</p>
        </section>
      </div>
    </main>
  );
}
