import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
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
  type ServerToClientEvents,
  type SocketError,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import {
  initialRoomStore,
  reduceRoomStore,
  type RoomStoreState,
} from "./RoomStore.js";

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
  socketError: SocketError | null;
  connectionError: string | null;
  connected: boolean;
  clearSocketError: () => void;
  clearRoom: () => void;
  clearGameEnd: () => void;
  roomNotice: string | null;
  clearRoomNotice: () => void;
  navigationIntent: string | null;
  requestRoomNavigation: (code: string) => void;
  clearNavigationIntent: () => void;
  acceptRoomSnapshot: (snapshot: RoomState) => void;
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
  const [socket, setSocket] = useState<LeapSocket | null>(null);
  const [roomStore, dispatchRoom] = useReducer(
    reduceRoomStore,
    initialRoomStore,
  );
  const roomStoreRef = useRef(roomStore);
  roomStoreRef.current = roomStore;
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
  const [socketError, setSocketError] = useState<SocketError | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [navigationIntent, setNavigationIntent] = useState<string | null>(null);
  const room = roomStore.kind === "inRoom" ? roomStore.snapshot : null;
  const roomNotice = roomStore.kind === "ended" ? roomStore.message : null;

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
  }, []);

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

    nextSocket.on("connect", () => {
      setConnected(true);
      setConnectionError(null);
      nextSocket.auth = { token: accessTokenRef.current ?? "" };
      const previouslyInRoom = roomStoreRef.current.kind === "inRoom";
      recordRoomEvent("room:sync:request", { previouslyInRoom });
      nextSocket.emit(SOCKET_EVENTS.roomSync, (result) => {
        recordRoomEvent("room:sync:ack", result);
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
    nextSocket.on("disconnect", () => setConnected(false));
    nextSocket.on("connect_error", (error) => {
      setConnected(false);
      setConnectionError(error.message);
    });
    nextSocket.on(SOCKET_EVENTS.roomState, (snapshot) => {
      recordRoomEvent("room:state", snapshot);
      if (!snapshot.players.some((player) => player.userId === userId)) {
        if (
          roomStoreRef.current.kind === "inRoom" &&
          roomStoreRef.current.snapshot.roomId === snapshot.roomId
        ) {
          dispatchRoom({
            type: "left",
            roomId: snapshot.roomId,
            message: "You are no longer in this room.",
          });
          clearGameState();
        }
        return;
      }
      dispatchRoom({ type: "snapshot", snapshot });
      setSocketError(null);
      if (snapshot.status === "lobby") {
        setCountdown(null);
        setGameText(null);
        setGameProgress(null);
        setGameQuestion(null);
        setGameAnswerResult(null);
        setGameRound(null);
        setGameScores(null);
      } else if (
        snapshot.status === "countdown" ||
        snapshot.status === "playing"
      ) {
        setGameEnd(null);
      }
    });
    nextSocket.on(SOCKET_EVENTS.gameCountdown, setCountdown);
    nextSocket.on(SOCKET_EVENTS.gameText, (chunk) => {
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
    nextSocket.on(SOCKET_EVENTS.gameProgress, setGameProgress);
    nextSocket.on(SOCKET_EVENTS.gameQuestion, (question) => {
      setGameQuestion(question);
      setGameRound(null);
      setGameAnswerResult(null);
    });
    nextSocket.on(SOCKET_EVENTS.gameAnswerResult, setGameAnswerResult);
    nextSocket.on(SOCKET_EVENTS.gameRound, setGameRound);
    nextSocket.on(SOCKET_EVENTS.gameScores, setGameScores);
    nextSocket.on(SOCKET_EVENTS.gameEnd, (result) => {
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
        dispatchRoom({
          type: "sync",
          snapshot: null,
          previouslyInRoom: roomStoreRef.current.kind === "inRoom",
        });
        clearGameState();
      }
    });
    nextSocket.on(SOCKET_EVENTS.roomClosed, (event) => {
      recordRoomEvent("room:closed", event);
      const message =
        event.reason === "idle"
          ? "Room closed after 15 minutes of inactivity."
          : "Room ended.";
      dispatchRoom({ type: "closed", roomId: event.roomId, message });
      setSocketError({ code: "ROOM_NOT_FOUND", message });
      clearGameState();
    });
    nextSocket.on(SOCKET_EVENTS.roomKicked, (event) => {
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
      recordRoomEvent("room:left", event);
      dispatchRoom({ type: "left", roomId: event.roomId });
      clearGameState();
    });

    nextSocket.connect();
    return () => {
      nextSocket.disconnect();
      if (socketRef.current === nextSocket) socketRef.current = null;
    };
  }, [hasProfile, userId, clearGameState, recordRoomEvent]);

  const clearSocketError = useCallback(() => setSocketError(null), []);
  const clearRoom = useCallback(() => {
    dispatchRoom({ type: "clear" });
    clearGameState();
  }, [clearGameState]);
  const clearRoomNotice = useCallback(
    () => dispatchRoom({ type: "clear" }),
    [],
  );
  const clearGameEnd = useCallback(() => setGameEnd(null), []);
  const requestRoomNavigation = useCallback(
    (code: string) => setNavigationIntent(code),
    [],
  );
  const clearNavigationIntent = useCallback(
    () => setNavigationIntent(null),
    [],
  );
  const acceptRoomSnapshot = useCallback((snapshot: RoomState) => {
    dispatchRoom({ type: "snapshot", snapshot });
  }, []);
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
      socketError,
      connectionError,
      connected,
      clearSocketError,
      clearRoom,
      clearGameEnd,
      roomNotice,
      clearRoomNotice,
      navigationIntent,
      requestRoomNavigation,
      clearNavigationIntent,
      acceptRoomSnapshot,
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
      socketError,
      connectionError,
      connected,
      clearSocketError,
      clearRoom,
      clearGameEnd,
      roomNotice,
      clearRoomNotice,
      navigationIntent,
      requestRoomNavigation,
      clearNavigationIntent,
      acceptRoomSnapshot,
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
