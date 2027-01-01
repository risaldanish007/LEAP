import type { RoomState } from "@leap/shared";

export type RoomStoreState =
  | { kind: "none" }
  | { kind: "inRoom"; snapshot: RoomState }
  | {
      kind: "ended";
      roomId: string | null;
      code: string | null;
      version: number | null;
      message: string;
    };

export type RoomStoreAction =
  | { type: "snapshot"; snapshot: RoomState }
  | { type: "joined"; snapshot: RoomState }
  | { type: "sync"; snapshot: RoomState | null; previouslyInRoom: boolean }
  | {
      type: "ended";
      roomId: string | null;
      code: string | null;
      message: string;
    }
  | {
      type: "left";
      roomId: string;
      code?: string;
      version?: number;
      message?: string;
    }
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
  if (action.type === "joined")
    return applyJoinedSnapshot(state, action.snapshot);
  if (action.type === "sync") {
    if (action.snapshot) return applySnapshot(state, action.snapshot);
    if (action.previouslyInRoom || state.kind === "inRoom") {
      return {
        kind: "ended",
        roomId: state.kind === "inRoom" ? state.snapshot.roomId : null,
        code: state.kind === "inRoom" ? state.snapshot.code : null,
        version: state.kind === "inRoom" ? state.snapshot.version : null,
        message: "Room ended.",
      };
    }
    return state.kind === "ended" ? state : initialRoomStore;
  }

  if (action.type === "ended") return finishRoom(state, action);

  if (state.kind === "inRoom" && state.snapshot.roomId !== action.roomId) {
    return state;
  }
  if (state.kind === "ended" && state.roomId === action.roomId) return state;
  const message =
    action.type === "left"
      ? (action.message ?? "You left the room.")
      : action.message;
  const ended = finishRoom(state, {
    type: "ended",
    roomId: action.roomId,
    code:
      state.kind === "inRoom" && state.snapshot.roomId === action.roomId
        ? state.snapshot.code
        : action.type === "left"
          ? (action.code ?? null)
          : null,
    message,
  });
  if (
    action.type === "left" &&
    action.version !== undefined &&
    ended.kind === "ended"
  )
    return { ...ended, version: action.version };
  return ended;
}

function finishRoom(
  state: RoomStoreState,
  action: Extract<RoomStoreAction, { type: "ended" }>,
): RoomStoreState {
  if (
    state.kind === "inRoom" &&
    ((action.roomId !== null && state.snapshot.roomId !== action.roomId) ||
      (action.code !== null && state.snapshot.code !== action.code))
  ) {
    return state;
  }
  if (
    state.kind === "ended" &&
    state.roomId === action.roomId &&
    state.code === action.code
  ) {
    return state;
  }
  return {
    kind: "ended",
    roomId: action.roomId,
    code: action.code,
    version:
      state.kind === "inRoom" && state.snapshot.roomId === action.roomId
        ? state.snapshot.version
        : state.kind === "ended" &&
            state.roomId === action.roomId &&
            state.code === action.code
          ? state.version
          : null,
    message: action.message,
  };
}

function applyJoinedSnapshot(
  state: RoomStoreState,
  snapshot: RoomState,
): RoomStoreState {
  if (
    state.kind === "ended" &&
    state.roomId === snapshot.roomId &&
    state.version !== null &&
    snapshot.version <= state.version
  ) {
    return state;
  }
  if (state.kind === "inRoom") {
    if (state.snapshot.roomId !== snapshot.roomId) return state;
    if (snapshot.version <= state.snapshot.version) return state;
  }
  return { kind: "inRoom", snapshot };
}

function applySnapshot(
  state: RoomStoreState,
  snapshot: RoomState,
): RoomStoreState {
  if (
    state.kind === "ended" &&
    (state.roomId === snapshot.roomId || state.code === snapshot.code)
  )
    return state;
  if (state.kind === "inRoom") {
    if (state.snapshot.roomId !== snapshot.roomId) return state;
    if (snapshot.version <= state.snapshot.version) return state;
  }
  return { kind: "inRoom", snapshot };
}
