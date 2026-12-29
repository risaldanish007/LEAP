import type { SocketErrorCode } from "@leap/shared";
import type { RoomStoreState } from "../socket/RoomStore.js";

export const ROOM_EXIT_ROUTE = "/room-exit";

export function getRoomExitRedirect(
  pathname: string,
  roomStore: RoomStoreState,
  socketErrorCode: SocketErrorCode | null,
): string | null {
  if (pathname === ROOM_EXIT_ROUTE) return null;
  const isRoomRoute = /^\/room\/[^/]+(?:\/game)?$/u.test(pathname);
  if (!isRoomRoute) return null;
  if (roomStore.kind === "ended") return ROOM_EXIT_ROUTE;
  if (roomStore.kind === "none" && socketErrorCode === "ROOM_NOT_FOUND")
    return ROOM_EXIT_ROUTE;
  return null;
}
