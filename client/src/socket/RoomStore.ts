import type { RoomState } from "@leap/shared";

export type RoomStoreState =
  | { kind: "none" }
  | { kind: "inRoom"; snapshot: RoomState }
  | { kind: "ended"; message: string };

export type RoomStoreAction =
  | { type: "snapshot"; snapshot: RoomState }
  | { type: "sync"; snapshot: RoomState | null; previouslyInRoom: boolean }
  | { type: "left"; roomId: string; message?: string }
  | { type: "kicked"; roomId: string; message: string }
  | { type: "closed"; roomId: string; message: string }
  | { type: "clear" };

export const initialRoomStore: RoomStoreState = { kind: "none" };

export function reduceRoomStore(
  state: RoomStoreState,
  action: RoomStoreAction,
): RoomStoreState {
  if (action.type === "clear") return initialRoomStore;
  if (action.type === "snapshot") return applySnapshot(state, action.snapshot);
  if (action.type === "sync") {
    if (action.snapshot) return applySnapshot(state, action.snapshot);
    if (action.previouslyInRoom || state.kind === "inRoom") {
      return { kind: "ended", message: "Room ended." };
    }
    return state.kind === "ended" ? state : initialRoomStore;
  }

  if (state.kind === "inRoom" && state.snapshot.roomId !== action.roomId) {
    return state;
  }
  const message =
    action.type === "left"
      ? (action.message ?? "You left the room.")
      : action.message;
  return { kind: "ended", message };
}

function applySnapshot(
  state: RoomStoreState,
  snapshot: RoomState,
): RoomStoreState {
  if (state.kind === "inRoom") {
    if (state.snapshot.roomId !== snapshot.roomId) return state;
    if (snapshot.version <= state.snapshot.version) return state;
  }
  return { kind: "inRoom", snapshot };
}
