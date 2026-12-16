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
  type ServerToClientEvents,
  type SocketError,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";

type LeapSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface SocketContextValue {
  socket: LeapSocket | null;
  room: RoomState | null;
  socketError: SocketError | null;
  connectionError: string | null;
  connected: boolean;
  clearSocketError: () => void;
  clearRoom: () => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);
const serverUrl = import.meta.env.VITE_SERVER_URL ?? "http://localhost:3000";

export function SocketProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const accessToken = session?.access_token;
  const hasProfile = Boolean(profile);
  const [socket, setSocket] = useState<LeapSocket | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [socketError, setSocketError] = useState<SocketError | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const lastSocketId = useRef<string | undefined>(undefined);
  const roomCodeRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    roomCodeRef.current = room?.code;
    if (!socket || !accessToken) return;
    socket.auth = {
      token: accessToken,
      previousSocketId: socket.id ?? lastSocketId.current,
      ...(room?.code ? { previousRoomCode: room.code } : {}),
    };
  }, [socket, accessToken, room?.code]);

  useEffect(() => {
    if (!accessToken || !hasProfile) {
      setSocket(null);
      setRoom(null);
      setSocketError(null);
      setConnectionError(null);
      setConnected(false);
      return;
    }

    const previousSocketId = lastSocketId.current;
    const nextSocket = io(serverUrl, {
      autoConnect: false,
      auth: {
        token: accessToken,
        ...(previousSocketId ? { previousSocketId } : {}),
      },
    }) as LeapSocket;

    setSocket(nextSocket);
    setSocketError(null);
    setConnectionError(null);
    nextSocket.on("connect", () => {
      setConnected(true);
      setConnectionError(null);
      nextSocket.auth = {
        token: accessToken,
        previousSocketId: nextSocket.id,
        ...(roomCodeRef.current
          ? { previousRoomCode: roomCodeRef.current }
          : {}),
      };
    });
    nextSocket.on("disconnect", () => setConnected(false));
    nextSocket.on("connect_error", (error) => {
      setConnected(false);
      setConnectionError(error.message);
    });
    nextSocket.on(SOCKET_EVENTS.roomState, (nextRoom) => {
      setRoom(nextRoom);
      setSocketError(null);
    });
    nextSocket.on(SOCKET_EVENTS.error, (error) => {
      setSocketError(error);
      if (error.code === "ROOM_ENDED") setRoom(null);
    });

    nextSocket.connect();

    return () => {
      if (nextSocket.id) lastSocketId.current = nextSocket.id;
      nextSocket.disconnect();
    };
  }, [accessToken, hasProfile]);

  const clearSocketError = useCallback(() => setSocketError(null), []);
  const clearRoom = useCallback(() => setRoom(null), []);

  const value = useMemo(
    () => ({
      socket,
      room,
      socketError,
      connectionError,
      connected,
      clearSocketError,
      clearRoom,
    }),
    [
      socket,
      room,
      socketError,
      connectionError,
      connected,
      clearSocketError,
      clearRoom,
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
