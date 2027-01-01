import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import {
  SOCKET_EVENTS,
  type ClientToServerEvents,
  type RoomState,
  type GameCountdown,
  type GameEnd,
  type GameProgress,
  type GameText,
  type GameQuestion,
  type GameAnswerResult,
  type GameRound,
  type GameScores,
  type GameProblem,
  type GameMathResult,
  type ServerToClientEvents,
  type SocketError,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import {
  initialRoomStore,
  reduceRoomStore,
  type RoomStoreAction,
  type RoomStoreState,
} from "./RoomStore.js";
import {
  emitWithTimeout,
  runRoomLeave,
  ROOM_SYNC_ACK_TIMEOUT_MS,
  type RoomSyncAck,
} from "./roomActions.js";

type LeapSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
interface RoomDebugEvent {
  at: string;
  event: string;
  detail: string;
}

interface SocketContextValue {
  socket: LeapSocket | null;
  room: RoomState | null;
  roomStore: RoomStoreState;
  roomEvents: RoomDebugEvent[];
  countdown: GameCountdown | null;
  gameText: GameText | null;
  gameProgress: GameProgress | null;
  gameEnd: GameEnd | null;
  gameQuestion: GameQuestion | null;
  gameAnswerResult: GameAnswerResult | null;
  gameRound: GameRound | null;
  gameScores: GameScores | null;
  gameProblem: GameProblem | null;
  gameMathResult: GameMathResult | null;
  socketError: SocketError | null;
  connectionError: string | null;
  connected: boolean;
  clearSocketError: () => void;
  clearRoom: () => void;
  leaveRoom: () => Promise<void>;
  clearGameEnd: (matchId?: string) => void;
  navigationIntent: string | null;
  requestRoomNavigation: (code: string) => void;
  clearNavigationIntent: () => void;
  acceptRoomSnapshot: (snapshot: RoomState) => void;
  acceptJoinedRoomSnapshot: (snapshot: RoomState) => void;
  markRoomEnded: (
    message: string,
    roomId: string | null,
    code: string | null,
  ) => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);
const serverUrl = import.meta.env.VITE_SERVER_URL ?? "http://localhost:3000";

export function SocketProvider({ children }: { children: ReactNode }) {
  const { session, profile, refreshProfile } = useAuth();
  const accessToken = session?.access_token;
  const userId = session?.user.id;
  const hasProfile = Boolean(profile);
  const accessTokenRef = useRef(accessToken);
  accessTokenRef.current = accessToken;
  const refreshProfileRef = useRef(refreshProfile);
  refreshProfileRef.current = refreshProfile;
  const socketRef = useRef<LeapSocket | null>(null);
  const leaveRoomPromiseRef = useRef<Promise<void> | null>(null);
  const [socket, setSocket] = useState<LeapSocket | null>(null);
  const [roomStore, setRoomStore] = useState<RoomStoreState>(initialRoomStore);
  const roomStoreRef = useRef(roomStore);
  const roomSyncRevisionRef = useRef(0);
  const [roomEvents, setRoomEvents] = useState<RoomDebugEvent[]>([]);
  const [countdown, setCountdown] = useState<GameCountdown | null>(null);
  const [gameText, setGameText] = useState<GameText | null>(null);
  const [gameProgress, setGameProgress] = useState<GameProgress | null>(null);
  const [gameEnd, setGameEnd] = useState<GameEnd | null>(null);
  const [gameQuestion, setGameQuestion] = useState<GameQuestion | null>(null);
  const [gameAnswerResult, setGameAnswerResult] =
    useState<GameAnswerResult | null>(null);
  const [gameRound, setGameRound] = useState<GameRound | null>(null);
  const [gameScores, setGameScores] = useState<GameScores | null>(null);
  const [gameProblem, setGameProblem] = useState<GameProblem | null>(null);
  const [gameMathResult, setGameMathResult] = useState<GameMathResult | null>(
    null,
  );
  const [socketError, setSocketError] = useState<SocketError | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [navigationIntent, setNavigationIntent] = useState<string | null>(null);
  const room = roomStore.kind === "inRoom" ? roomStore.snapshot : null;

  const recordRoomEvent = useCallback((event: string, detail: unknown) => {
    const item = {
      at: new Date().toISOString(),
      event,
      detail: JSON.stringify(detail),
    };
    setRoomEvents((current) => [...current, item].slice(-30));
  }, []);

  const clearGameState = useCallback(() => {
    setCountdown(null);
    setGameText(null);
    setGameProgress(null);
    setGameEnd(null);
    setGameQuestion(null);
    setGameAnswerResult(null);
    setGameRound(null);
    setGameScores(null);
    setGameProblem(null);
    setGameMathResult(null);
  }, []);

  // Socket packets can arrive in the same React batch. Check each against
  // the last accepted state before changing game data or navigation.
  const dispatchRoom = useCallback(
    (action: RoomStoreAction) => {
      const next = reduceRoomStore(roomStoreRef.current, action);
      if (next === roomStoreRef.current) return false;
      const prior = roomStoreRef.current;
      if (
        prior.kind === "inRoom" &&
        next.kind === "inRoom" &&
        prior.snapshot.matchId !== next.snapshot.matchId
      )
        clearGameState();
      roomStoreRef.current = next;
      setRoomStore(next);
      return true;
    },
    [clearGameState],
  );

  useEffect(() => {
    if (!socket) return;
    socket.auth = { token: accessToken ?? "" };
  }, [socket, accessToken]);

  useEffect(() => {
    if (!accessToken || !hasProfile || !userId) {
      const previousSocket = socketRef.current;
      socketRef.current = null;
      previousSocket?.disconnect();
      setSocket(null);
      roomSyncRevisionRef.current += 1;
      dispatchRoom({ type: "clear" });
      clearGameState();
      setSocketError(null);
      setConnectionError(null);
      setConnected(false);
      return;
    }

    const nextSocket = io(serverUrl, {
      autoConnect: false,
      auth: { token: accessTokenRef.current ?? "" },
    }) as LeapSocket;
    socketRef.current = nextSocket;
    setSocket(nextSocket);
    setSocketError(null);
    setConnectionError(null);

    let syncGeneration = 0;
    nextSocket.on("connect", () => {
      const generation = ++syncGeneration;
      setConnected(true);
      setConnectionError(null);
      nextSocket.auth = { token: accessTokenRef.current ?? "" };
      const previouslyInRoom = roomStoreRef.current.kind === "inRoom";
      const roomRevisionAtRequest = roomSyncRevisionRef.current;
      recordRoomEvent("room:sync:request", { previouslyInRoom });
      void emitWithTimeout<RoomSyncAck>(
        nextSocket,
        (timeoutMs) =>
          nextSocket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
        ROOM_SYNC_ACK_TIMEOUT_MS,
      ).then((result) => {
        if (
          generation !== syncGeneration ||
          socketRef.current !== nextSocket ||
          roomRevisionAtRequest !== roomSyncRevisionRef.current
        )
          return;
        recordRoomEvent("room:sync:ack", result);
        if (!result) {
          setSocketError({
            code: "SERVER_BUSY",
            message:
              "Could not confirm your room state. Reconnect to sync again.",
          });
          return;
        }
        if (!result.ok) {
          setSocketError({ code: result.code, message: result.message });
          return;
        }
        dispatchRoom({
          type: "sync",
          snapshot: result.snapshot,
          previouslyInRoom,
        });
        if (!result.snapshot && previouslyInRoom) clearGameState();
      });
    });
    nextSocket.on("disconnect", () => {
      syncGeneration += 1;
      setConnected(false);
    });
    nextSocket.on("connect_error", (error) => {
      setConnected(false);
      setConnectionError(error.message);
    });
    nextSocket.on(SOCKET_EVENTS.roomState, (snapshot) => {
      if (socketRef.current !== nextSocket) return;
      const current = roomStoreRef.current;
      if (
        current.kind === "inRoom" &&
        (current.snapshot.roomId !== snapshot.roomId ||
          current.snapshot.version >= snapshot.version)
      )
        return;
      recordRoomEvent("room:state", snapshot);
      if (!snapshot.players.some((player) => player.userId === userId)) {
        if (
          roomStoreRef.current.kind === "inRoom" &&
          roomStoreRef.current.snapshot.roomId === snapshot.roomId
        ) {
          roomSyncRevisionRef.current += 1;
          dispatchRoom({
            type: "ended",
            roomId: snapshot.roomId,
            code: snapshot.code,
            message: "You are no longer in this room.",
          });
          clearGameState();
        }
        return;
      }
      if (!dispatchRoom({ type: "snapshot", snapshot })) return;
      roomSyncRevisionRef.current += 1;
      setSocketError(null);
      if (snapshot.status === "lobby") {
        setCountdown(null);
        setGameText(null);
        setGameProgress(null);
        setGameQuestion(null);
        setGameAnswerResult(null);
        setGameRound(null);
        setGameScores(null);
        setGameProblem(null);
        setGameMathResult(null);
      } else if (
        snapshot.status === "countdown" ||
        snapshot.status === "playing"
      ) {
        setGameEnd(null);
      }
    });
    function currentMatch(matchId?: string) {
      const state = roomStoreRef.current;
      if (socketRef.current !== nextSocket) return false;
      // Legacy streams can arrive before the initial room:sync acknowledgement.
      if (state.kind === "none") return matchId === undefined;
      return state.kind === "inRoom" && state.snapshot.matchId === matchId;
    }
    nextSocket.on(SOCKET_EVENTS.gameCountdown, (value, id) => {
      if (currentMatch(id)) setCountdown(value);
    });
    nextSocket.on(SOCKET_EVENTS.gameText, (chunk, id) => {
      if (!currentMatch(id)) return;
      setGameText((previous) => {
        if (!previous || chunk.startIndex === 0) return chunk;
        if (chunk.startIndex < previous.startIndex + previous.text.length)
          return previous;
        return {
          startIndex: previous.startIndex,
          text: previous.text + chunk.text,
        };
      });
    });
    nextSocket.on(SOCKET_EVENTS.gameProgress, (value, id) => {
      if (currentMatch(id)) setGameProgress(value);
    });
    nextSocket.on(SOCKET_EVENTS.gameQuestion, (question, id) => {
      if (!currentMatch(id)) return;
      setGameQuestion(question);
      setGameRound(null);
      setGameAnswerResult(null);
    });
    nextSocket.on(SOCKET_EVENTS.gameAnswerResult, (value, id) => {
      if (currentMatch(id)) setGameAnswerResult(value);
    });
    nextSocket.on(SOCKET_EVENTS.gameRound, (value, id) => {
      if (currentMatch(id)) setGameRound(value);
    });
    nextSocket.on(SOCKET_EVENTS.gameScores, (value, id) => {
      if (currentMatch(id)) setGameScores(value);
    });
    nextSocket.on(SOCKET_EVENTS.gameProblem, (value, id) => {
      if (currentMatch(id)) setGameProblem(value);
    });
    nextSocket.on(SOCKET_EVENTS.gameMathResult, (value, id) => {
      if (currentMatch(id)) setGameMathResult(value);
    });
    nextSocket.on(SOCKET_EVENTS.gameEnd, (result, id) => {
      if (!currentMatch(id)) return;
      setGameEnd(result);
      if (result.xpSaved) {
        void refreshProfileRef.current().catch((error: unknown) => {
          console.error(
            "Could not refresh the player profile after the match.",
            error,
          );
        });
      }
    });
    nextSocket.on(SOCKET_EVENTS.error, (error) => {
      setSocketError(error);
      if (error.code === "ROOM_NOT_FOUND") {
        roomSyncRevisionRef.current += 1;
        dispatchRoom({
          type: "sync",
          snapshot: null,
          previouslyInRoom: roomStoreRef.current.kind === "inRoom",
        });
        clearGameState();
      }
    });
    function acceptsExit(roomId: string, version?: number) {
      const current = roomStoreRef.current;
      return (
        socketRef.current === nextSocket &&
        current.kind !== "ended" &&
        (current.kind !== "inRoom" ||
          (current.snapshot.roomId === roomId &&
            (version === undefined || version > current.snapshot.version)))
      );
    }
    nextSocket.on(SOCKET_EVENTS.roomClosed, (event) => {
      if (!acceptsExit(event.roomId)) return;
      roomSyncRevisionRef.current += 1;
      recordRoomEvent("room:closed", event);
      const message =
        event.reason === "idle"
          ? "Room closed after 15 minutes of inactivity."
          : "Room ended.";
      dispatchRoom({
        type: "closed",
        roomId: event.roomId,
        message,
      });
      setSocketError({ code: "ROOM_NOT_FOUND", message });
      clearGameState();
    });
    nextSocket.on(SOCKET_EVENTS.roomKicked, (event) => {
      if (!acceptsExit(event.roomId)) return;
      roomSyncRevisionRef.current += 1;
      recordRoomEvent("room:kicked", event);
      dispatchRoom({
        type: "kicked",
        roomId: event.roomId,
        message: event.message,
      });
      setSocketError({ code: "BANNED", message: event.message });
      clearGameState();
    });
    nextSocket.on(SOCKET_EVENTS.roomLeft, (event) => {
      if (!acceptsExit(event.roomId, event.version)) return;
      leaveRoomPromiseRef.current = null;
      setNavigationIntent(null);
      roomSyncRevisionRef.current += 1;
      recordRoomEvent("room:left", event);
      dispatchRoom({
        type: "left",
        roomId: event.roomId,
        code: event.code,
        version: event.version,
      });
      clearGameState();
    });

    nextSocket.connect();
    return () => {
      nextSocket.disconnect();
      if (socketRef.current === nextSocket) socketRef.current = null;
    };
  }, [hasProfile, userId, clearGameState, recordRoomEvent, dispatchRoom]);

  const clearSocketError = useCallback(() => setSocketError(null), []);
  const clearRoom = useCallback(() => {
    roomSyncRevisionRef.current += 1;
    dispatchRoom({ type: "clear" });
    clearGameState();
  }, [clearGameState, dispatchRoom]);
  const leaveRoom = useCallback(() => {
    if (leaveRoomPromiseRef.current) return leaveRoomPromiseRef.current;

    const currentRoom = roomStoreRef.current;
    if (currentRoom.kind !== "inRoom") {
      return Promise.reject(new Error("You are not in a room."));
    }
    const activeSocket = socketRef.current;
    if (!activeSocket?.connected) {
      return Promise.reject(new Error("Connection lost. Please try again."));
    }

    const promise = runRoomLeave(
      activeSocket,
      (timeoutMs) =>
        activeSocket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomLeave, {
          membership: {
            roomId: currentRoom.snapshot.roomId,
            version: currentRoom.snapshot.version,
          },
        }),
      (timeoutMs) =>
        activeSocket.timeout(timeoutMs).emitWithAck(SOCKET_EVENTS.roomSync),
      currentRoom.snapshot.roomId,
      userId ?? "",
    )
      .then((outcome) => {
        if (
          socketRef.current !== activeSocket ||
          leaveRoomPromiseRef.current !== promise
        )
          return;
        if (outcome.kind === "unknown") throw new Error(outcome.message);
        if (outcome.kind === "ack" && !outcome.result.ok)
          throw new Error(outcome.result.message);
        const roomClosed =
          outcome.kind === "ack" &&
          outcome.result.ok &&
          outcome.result.snapshot === null;

        roomSyncRevisionRef.current += 1;
        dispatchRoom({
          type: "ended",
          roomId: currentRoom.snapshot.roomId,
          code: currentRoom.snapshot.code,
          message: roomClosed ? "Room ended." : "You left the room.",
        });
        if (
          outcome.kind === "recovered" &&
          outcome.snapshot &&
          outcome.snapshot.roomId !== currentRoom.snapshot.roomId
        ) {
          dispatchRoom({ type: "snapshot", snapshot: outcome.snapshot });
        }
        clearGameState();
        setSocketError(null);
      })
      .finally(() => {
        if (leaveRoomPromiseRef.current === promise)
          leaveRoomPromiseRef.current = null;
      });
    leaveRoomPromiseRef.current = promise;
    return promise;
  }, [clearGameState, userId, dispatchRoom]);
  const clearGameEnd = useCallback((matchId?: string) => {
    const current = roomStoreRef.current;
    if (
      current.kind === "inRoom" &&
      current.snapshot.matchId === matchId &&
      current.snapshot.status === "lobby"
    )
      setGameEnd(null);
  }, []);
  const requestRoomNavigation = useCallback(
    (code: string) => setNavigationIntent(code),
    [],
  );
  const clearNavigationIntent = useCallback(
    () => setNavigationIntent(null),
    [],
  );
  const acceptRoomSnapshot = useCallback(
    (snapshot: RoomState) => {
      roomSyncRevisionRef.current += 1;
      dispatchRoom({ type: "snapshot", snapshot });
    },
    [dispatchRoom],
  );
  const acceptJoinedRoomSnapshot = useCallback(
    (snapshot: RoomState) => {
      roomSyncRevisionRef.current += 1;
      dispatchRoom({ type: "joined", snapshot });
    },
    [dispatchRoom],
  );
  const markRoomEnded = useCallback(
    (message: string, roomId: string | null, code: string | null) => {
      roomSyncRevisionRef.current += 1;
      dispatchRoom({ type: "ended", roomId, code, message });
    },
    [dispatchRoom],
  );
  const value = useMemo(
    () => ({
      socket,
      room,
      roomStore,
      roomEvents,
      countdown,
      gameText,
      gameProgress,
      gameEnd,
      gameQuestion,
      gameAnswerResult,
      gameRound,
      gameScores,
      gameProblem,
      gameMathResult,
      socketError,
      connectionError,
      connected,
      clearSocketError,
      clearRoom,
      leaveRoom,
      clearGameEnd,
      navigationIntent,
      requestRoomNavigation,
      clearNavigationIntent,
      acceptRoomSnapshot,
      acceptJoinedRoomSnapshot,
      markRoomEnded,
    }),
    [
      socket,
      room,
      roomStore,
      roomEvents,
      countdown,
      gameText,
      gameProgress,
      gameEnd,
      gameQuestion,
      gameAnswerResult,
      gameRound,
      gameScores,
      gameProblem,
      gameMathResult,
      socketError,
      connectionError,
      connected,
      clearSocketError,
      clearRoom,
      leaveRoom,
      clearGameEnd,
      navigationIntent,
      requestRoomNavigation,
      clearNavigationIntent,
      acceptRoomSnapshot,
      acceptJoinedRoomSnapshot,
      markRoomEnded,
    ],
  );

  const debugEnabled =
    new URLSearchParams(window.location.search).get("debug") === "1";
  return (
    <SocketContext.Provider value={value}>
      {children}
      {debugEnabled && (
        <aside className="fixed bottom-3 right-3 z-[100] max-h-[70vh] w-[min(32rem,90vw)] overflow-auto rounded-lg border border-cyan-500 bg-slate-950/95 p-3 font-mono text-xs text-cyan-100 shadow-xl">
          <strong>Room debug</strong>
          <p>Socket: {socket?.id ?? "not connected"}</p>
          <p>
            Connection:{" "}
            {connected ? "connected" : (connectionError ?? "connecting")}
          </p>
          <pre className="mt-2 whitespace-pre-wrap">
            {JSON.stringify(roomStore, null, 2)}
          </pre>
          <ol className="mt-2 space-y-1">
            {roomEvents.map((event, index) => (
              <li key={`${event.at}-${index}`}>
                {event.at} {event.event}: {event.detail}
              </li>
            ))}
          </ol>
        </aside>
      )}
    </SocketContext.Provider>
  );
}

export function useSocket(): SocketContextValue {
  const context = useContext(SocketContext);
  if (!context)
    throw new Error("useSocket must be used inside SocketProvider.");
  return context;
}
