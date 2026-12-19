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
  type ServerToClientEvents,
  type SocketError,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";

type LeapSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface SocketContextValue {
  socket: LeapSocket | null;
  room: RoomState | null;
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
}

const SocketContext = createContext<SocketContextValue | null>(null);
const serverUrl = import.meta.env.VITE_SERVER_URL ?? "http://localhost:3000";

export function SocketProvider({ children }: { children: ReactNode }) {
  const { session, profile, refreshProfile } = useAuth();
  const accessToken = session?.access_token;
  const userId = session?.user.id;
  const hasProfile = Boolean(profile);
  const [socket, setSocket] = useState<LeapSocket | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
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
  const roomCodeRef = useRef<string | undefined>(undefined);
  roomCodeRef.current = room?.code;
  const clearRoomState = useCallback(() => {
    setRoom(null);
    setRoomNotice(null);
    setSocketError(null);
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
    if (!accessToken || !hasProfile) {
      setSocket(null);
      setRoom(null);
      setCountdown(null);
      setGameText(null);
      setGameProgress(null);
      setGameEnd(null);
      setGameQuestion(null);
      setGameAnswerResult(null);
      setGameRound(null);
      setGameScores(null);
      setSocketError(null);
      setConnectionError(null);
      setConnected(false);
      return;
    }

    const nextSocket = io(serverUrl, {
      autoConnect: false,
      auth: { token: accessToken },
    }) as LeapSocket;

    setSocket(nextSocket);
    setSocketError(null);
    setConnectionError(null);
    nextSocket.on("connect", () => {
      setConnected(true);
      setConnectionError(null);
      nextSocket.auth = { token: accessToken };
    });
    nextSocket.on("disconnect", () => setConnected(false));
    nextSocket.on("connect_error", (error) => {
      setConnected(false);
      setConnectionError(error.message);
    });
    nextSocket.on(SOCKET_EVENTS.roomState, (nextRoom) => {
      if (!nextRoom.players.some((player) => player.userId === userId)) {
        if (roomCodeRef.current === nextRoom.code) clearRoomState();
        return;
      }
      setRoom(nextRoom);
      setRoomNotice(null);
      setSocketError(null);
      if (nextRoom.status === "lobby") {
        setCountdown(null);
        setGameText(null);
        setGameProgress(null);
        setGameQuestion(null);
        setGameAnswerResult(null);
        setGameRound(null);
        setGameScores(null);
      } else if (
        nextRoom.status === "countdown" ||
        nextRoom.status === "playing"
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
        void refreshProfile().catch((error: unknown) => {
          console.error(
            "Could not refresh the player profile after the match.",
            error,
          );
        });
      }
    });
    nextSocket.on(SOCKET_EVENTS.error, (error) => {
      setSocketError(error);
      if (error.code === "ROOM_ENDED" || error.code === "ROOM_NOT_FOUND") {
        setRoom(null);
        setRoomNotice("Room ended.");
        setGameEnd(null);
        setCountdown(null);
        setGameText(null);
        setGameProgress(null);
        setGameQuestion(null);
        setGameAnswerResult(null);
        setGameRound(null);
        setGameScores(null);
      }
    });
    nextSocket.on(SOCKET_EVENTS.roomClosed, (event) => {
      setRoom(null);
      const message =
        event.reason === "idle"
          ? "Room closed after 15 minutes of inactivity."
          : "Room ended.";
      setRoomNotice(message);
      setSocketError({ code: "ROOM_ENDED", message });
      setGameEnd(null);
      setCountdown(null);
      setGameText(null);
      setGameProgress(null);
      setGameQuestion(null);
      setGameAnswerResult(null);
      setGameRound(null);
      setGameScores(null);
    });
    nextSocket.on(SOCKET_EVENTS.roomKicked, (event) => {
      setRoom(null);
      setRoomNotice(event.message);
      setSocketError({ code: "ROOM_BANNED", message: event.message });
      setGameEnd(null);
      setCountdown(null);
      setGameText(null);
      setGameProgress(null);
      setGameQuestion(null);
      setGameAnswerResult(null);
      setGameRound(null);
      setGameScores(null);
    });
    nextSocket.on(SOCKET_EVENTS.roomLeft, (event) => {
      if (roomCodeRef.current === event.code) {
        clearRoomState();
        setRoomNotice("You left the room.");
      }
    });

    nextSocket.connect();

    return () => {
      nextSocket.disconnect();
    };
  }, [accessToken, hasProfile, refreshProfile, userId, clearRoomState]);

  const clearSocketError = useCallback(() => setSocketError(null), []);
  const clearRoom = clearRoomState;
  const clearRoomNotice = useCallback(() => setRoomNotice(null), []);
  const clearGameEnd = useCallback(() => setGameEnd(null), []);

  const value = useMemo(
    () => ({
      socket,
      room,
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
    }),
    [
      socket,
      room,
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
    ],
  );

  return (
    <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
  );
}

export function useSocket(): SocketContextValue {
  const context = useContext(SocketContext);
  if (!context)
    throw new Error("useSocket must be used inside SocketProvider.");
  return context;
}
