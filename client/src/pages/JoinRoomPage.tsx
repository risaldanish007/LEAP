import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { roomJoinSchema, SOCKET_EVENTS } from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { useSocket } from "../socket/SocketProvider.js";
import { runRoomAction } from "../socket/roomActions.js";
import "./JoinRoomPage.css";

export function JoinRoomPage() {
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
    ).then((outcome) => {
      setJoining(false);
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
    });
  }

  const errorMessage = formError || socketError?.message || connectionError;

  return (
    <main className="arena-page room-join-page">
      <div className="room-join-layout">
        <section aria-labelledby="room-join-title" className="room-join-main">
          <Link className="room-join-back" to="/">
            <span aria-hidden="true">←</span>
            Back to Arena
          </Link>

          <div className="room-join-intro">
            <p className="arena-eyebrow room-join-eyebrow">
              <span aria-hidden="true" className="arena-status-led" />
              Multiplayer access
            </p>
            <h1 id="room-join-title">Enter the Arena.</h1>
            <p>Join a room and challenge your friends.</p>
          </div>

          <form className="room-join-form arena-panel" onSubmit={joinRoom}>
            <div className="room-join-form-heading">
              <div>
                <p className="arena-micro-label">Room coordinates</p>
                <h2>Enter your invite code</h2>
              </div>
              <span aria-hidden="true" className="room-join-step">
                01
              </span>
            </div>

            <label htmlFor="room-code">Room code</label>
            <div className="room-join-input-wrap">
              <input
                aria-describedby={
                  errorMessage
                    ? "room-code-help room-code-error"
                    : "room-code-help"
                }
                aria-invalid={Boolean(errorMessage)}
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                className="room-join-input"
                id="room-code"
                inputMode="text"
                onChange={(event) => {
                  setCode(
                    event.target.value
                      .replace(/\s/g, "")
                      .toUpperCase()
                      .slice(0, 6),
                  );
                  setFormError("");
                }}
                placeholder="ABC234"
                required
                spellCheck={false}
                value={code}
              />
              <span aria-hidden="true" className="room-join-input-count">
                {code.length}/6
              </span>
            </div>
            <p className="room-join-help" id="room-code-help">
              Use the six-character code shared by your host.
            </p>

            {errorMessage && (
              <p className="room-join-error" id="room-code-error" role="alert">
                <span aria-hidden="true" className="room-join-error-mark">
                  !
                </span>
                {errorMessage}
              </p>
            )}
            {formErrorCode === "ALREADY_IN_ROOM" && room && (
              <Link
                className="room-join-context-link"
                to={`/room/${room.code}`}
              >
                Open your current room <span aria-hidden="true">↗</span>
              </Link>
            )}
            {socketError &&
              [
                "ROOM_NOT_FOUND",
                "ROOM_FULL",
                "ROOM_STARTED",
                "BANNED",
              ].includes(socketError.code) && (
                <Link className="room-join-context-link" to="/">
                  Back to Arena <span aria-hidden="true">↗</span>
                </Link>
              )}

            <button
              className="room-join-submit"
              disabled={!connected || joining}
              type="submit"
            >
              <span>{joining ? "Joining arena..." : "Join Room"}</span>
              {joining ? (
                <span aria-hidden="true" className="room-join-spinner" />
              ) : (
                <span aria-hidden="true" className="room-join-arrow">
                  →
                </span>
              )}
            </button>
            {!connected && !connectionError && (
              <p aria-live="polite" className="room-join-connection">
                Connecting to the arena...
              </p>
            )}
          </form>
        </section>
      </div>
    </main>
  );
}
