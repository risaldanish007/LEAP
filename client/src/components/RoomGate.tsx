import { useEffect, type ReactNode } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useSocket } from "../socket/SocketProvider.js";
import { getRoomExitRedirect, ROOM_EXIT_ROUTE } from "./roomNavigation.js";

export function RoomGate() {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    room,
    roomStore,
    gameEnd,
    socketError,
    navigationIntent,
    clearNavigationIntent,
  } = useSocket();
  const createOrJoinPage =
    location.pathname === "/rooms/create" ||
    location.pathname === "/rooms/join";
  const routeMatch = location.pathname.match(/^\/room\/([^/]+)(\/game)?$/);
  const routeCode = routeMatch?.[1]?.toUpperCase();
  const exitRedirect = getRoomExitRedirect(
    location.pathname,
    roomStore,
    socketError?.code ?? null,
  );

  useEffect(() => {
    if (exitRedirect) {
      navigate(exitRedirect, { replace: true });
      return;
    }
    if (location.pathname === ROOM_EXIT_ROUTE) {
      if (room)
        navigate(
          room.status === "lobby"
            ? `/room/${room.code}`
            : `/room/${room.code}/game`,
          { replace: true },
        );
      return;
    }
    if (!room) return;
    if (navigationIntent && navigationIntent === room.code) {
      clearNavigationIntent();
      navigate(
        room.status === "lobby"
          ? `/room/${room.code}`
          : `/room/${room.code}/game`,
        { replace: true },
      );
      return;
    }
    if (createOrJoinPage) return;
    if (routeCode && routeCode !== room.code) return;
    if (!routeCode) {
      navigate(
        room.status === "lobby"
          ? `/room/${room.code}`
          : `/room/${room.code}/game`,
        { replace: true },
      );
      return;
    }
    const atGameRoute = location.pathname.endsWith("/game");
    const shouldBeGameRoute = room.status !== "lobby" || gameEnd !== null;
    if (atGameRoute !== shouldBeGameRoute) {
      navigate(
        shouldBeGameRoute ? `/room/${room.code}/game` : `/room/${room.code}`,
        { replace: true },
      );
    }
  }, [
    room,
    exitRedirect,
    gameEnd,
    socketError,
    navigationIntent,
    clearNavigationIntent,
    createOrJoinPage,
    routeCode,
    location.pathname,
    navigate,
  ]);

  // Unmount invite effects before the navigation effect runs.
  if (exitRedirect) return null;
  if (room && routeCode && routeCode !== room.code) {
    return (
      <GateMessage title="You are already in a room">
        <Link className="font-semibold text-cyan-300" to={`/room/${room.code}`}>
          Open your current room ({room.code})
        </Link>
      </GateMessage>
    );
  }

  return <Outlet />;
}

function GateMessage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center gap-4 px-5 pb-12 pt-24 sm:px-10">
      <h1 className="text-3xl font-bold text-white">{title}</h1>
      {children}
    </main>
  );
}
