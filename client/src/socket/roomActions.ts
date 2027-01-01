import type {
  RoomActionAck as SharedRoomActionAck,
  RoomState,
  RoomChangeGamePayload,
} from "@leap/shared";

export const ROOM_ACTION_ACK_TIMEOUT_MS = 10_000;
export const ROOM_SYNC_ACK_TIMEOUT_MS = 5_000;

export type RoomActionExpectation =
  | { type: "create"; userId: string }
  | { type: "join"; userId: string; code: string }
  | { type: "start"; userId: string; roomId: string }
  | { type: "changeGame"; userId: string; settings: RoomChangeGamePayload }
  | {
      type: "kick";
      userId: string;
      roomId: string;
      targetUserId: string;
    }
  | { type: "rematch"; userId: string; roomId: string };

export type RoomSyncAck = SharedRoomActionAck<{ snapshot: RoomState | null }>;
export type RoomLeaveAck = SharedRoomActionAck<{ snapshot: RoomState | null }>;

export type RoomLeaveOutcome =
  | { kind: "ack"; result: RoomLeaveAck }
  | { kind: "recovered"; snapshot: RoomState | null }
  | { kind: "unknown"; message: string };

type RoomActionAckFor<T extends RoomActionExpectation> = T extends {
  type: "create";
}
  ? SharedRoomActionAck<{ code: string; snapshot: RoomState }>
  : SharedRoomActionAck<{ snapshot: RoomState }>;

export type RoomActionOutcome<T extends { ok: boolean }> =
  | { kind: "ack"; result: T }
  | { kind: "recovered"; snapshot: RoomState }
  | {
      kind: "unknown";
      snapshot: RoomState | null;
      message: string;
    };

interface AckSocket {
  connected: boolean;
  once(event: "disconnect", listener: () => void): unknown;
  off(event: "disconnect", listener: () => void): unknown;
}

export async function runRoomAction<T extends RoomActionExpectation>(
  socket: AckSocket,
  send: (timeoutMs: number) => Promise<RoomActionAckFor<T>>,
  syncRoom: (timeoutMs: number) => Promise<RoomSyncAck>,
  expectation: T,
): Promise<RoomActionOutcome<RoomActionAckFor<T>>> {
  const result = await emitWithTimeout<RoomActionAckFor<T>>(
    socket,
    send,
    ROOM_ACTION_ACK_TIMEOUT_MS,
  );
  if (result) return { kind: "ack", result };

  const sync = await emitWithTimeout<RoomSyncAck>(
    socket,
    syncRoom,
    ROOM_SYNC_ACK_TIMEOUT_MS,
  );
  if (
    sync?.ok &&
    sync.snapshot &&
    roomActionApplied(expectation, sync.snapshot)
  ) {
    return { kind: "recovered", snapshot: sync.snapshot };
  }

  return {
    kind: "unknown",
    snapshot: sync?.ok ? (sync.snapshot ?? null) : null,
    message:
      sync && !sync.ok && sync.code === "RATE_LIMITED"
        ? sync.message
        : "The acknowledgement timed out and the server could not confirm the result. Reconnect to check the room before trying again.",
  };
}

export async function runRoomLeave(
  socket: AckSocket,
  sendLeave: (timeoutMs: number) => Promise<RoomLeaveAck>,
  syncRoom: (timeoutMs: number) => Promise<RoomSyncAck>,
  roomId: string,
  userId: string,
): Promise<RoomLeaveOutcome> {
  const result = await emitWithTimeout<RoomLeaveAck>(
    socket,
    sendLeave,
    ROOM_ACTION_ACK_TIMEOUT_MS,
  );
  if (result) return { kind: "ack", result };

  const sync = await emitWithTimeout<RoomSyncAck>(
    socket,
    syncRoom,
    ROOM_SYNC_ACK_TIMEOUT_MS,
  );
  if (sync?.ok) {
    const stillInRoom =
      sync.snapshot?.roomId === roomId &&
      sync.snapshot.players.some((player) => player.userId === userId);
    if (!stillInRoom) return { kind: "recovered", snapshot: sync.snapshot };
  }

  return {
    kind: "unknown",
    message:
      sync && !sync.ok && sync.code === "RATE_LIMITED"
        ? sync.message
        : "Could not confirm that you left the room. Reconnect to check your membership before trying again.",
  };
}

export function emitWithTimeout<T>(
  socket: AckSocket,
  send: (timeoutMs: number) => Promise<T>,
  timeoutMs: number,
): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: T | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      socket.off("disconnect", onDisconnect);
      resolve(result);
    };
    const onDisconnect = () => finish(null);
    const timeout = setTimeout(() => finish(null), timeoutMs);

    if (!socket.connected) {
      finish(null);
      return;
    }
    socket.once("disconnect", onDisconnect);
    try {
      void send(timeoutMs).then(
        (result) => finish(result),
        () => finish(null),
      );
    } catch {
      finish(null);
    }
  });
}

export function roomActionApplied(
  expectation: RoomActionExpectation,
  snapshot: RoomState,
): boolean {
  const memberPresent = snapshot.players.some(
    (player) => player.userId === expectation.userId,
  );
  switch (expectation.type) {
    case "create":
      return snapshot.hostId === expectation.userId && memberPresent;
    case "join":
      return snapshot.code === expectation.code && memberPresent;
    case "start":
      return (
        snapshot.roomId === expectation.roomId &&
        memberPresent &&
        (snapshot.status === "countdown" ||
          snapshot.status === "playing" ||
          snapshot.status === "results")
      );
    case "changeGame": {
      const { roomId, version, mode, timerSeconds } = expectation.settings;
      return (
        memberPresent &&
        snapshot.roomId === roomId &&
        snapshot.version > version &&
        snapshot.status === "lobby" &&
        !snapshot.matchId &&
        snapshot.mode === mode &&
        snapshot.timerSeconds === timerSeconds
      );
    }
    case "kick":
      return (
        snapshot.roomId === expectation.roomId &&
        snapshot.hostId === expectation.userId &&
        !snapshot.players.some(
          (player) => player.userId === expectation.targetUserId,
        )
      );
    case "rematch":
      return (
        snapshot.roomId === expectation.roomId &&
        memberPresent &&
        snapshot.status === "lobby"
      );
  }
}
