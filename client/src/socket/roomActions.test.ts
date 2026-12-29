import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  RoomActionAck as SharedRoomActionAck,
  RoomState,
} from "@leap/shared";
import {
  ROOM_ACTION_ACK_TIMEOUT_MS,
  roomActionApplied,
  runRoomLeave,
  runRoomAction,
  type RoomLeaveAck,
  type RoomActionExpectation,
  type RoomSyncAck,
} from "./roomActions.js";

const userId = "10000000-0000-4000-8000-000000000001";
const targetUserId = "10000000-0000-4000-8000-000000000002";
type AnyRoomAck =
  | SharedRoomActionAck<{ snapshot: RoomState }>
  | SharedRoomActionAck<{ code: string; snapshot: RoomState }>;

function neverRoomAck(): Promise<AnyRoomAck> {
  return new Promise(() => undefined);
}

function room(overrides: Partial<RoomState> = {}): RoomState {
  return {
    roomId: "room-id",
    version: 4,
    code: "ABC234",
    hostId: userId,
    mode: "type-battle",
    size: 2,
    timerSeconds: 30,
    status: "lobby",
    players: [
      {
        userId,
        username: "PlayerOne",
        level: 1,
        domain: "python-dev",
        isHost: true,
        connected: true,
        forfeited: false,
      },
    ],
    ...overrides,
  };
}

class FakeSocket {
  connected = true;
  private disconnectListeners = new Set<() => void>();

  once(_event: "disconnect", listener: () => void): this {
    this.disconnectListeners.add(listener);
    return this;
  }

  off(_event: "disconnect", listener: () => void): this {
    this.disconnectListeners.delete(listener);
    return this;
  }

  disconnect(): void {
    this.connected = false;
    for (const listener of this.disconnectListeners) listener();
  }
}

afterEach(() => vi.useRealTimers());

describe("room action acknowledgement recovery", () => {
  it("recognizes completed create, join, start, kick, and rematch state", () => {
    const expectations: Array<[RoomActionExpectation, RoomState]> = [
      [{ type: "create", userId }, room()],
      [{ type: "join", userId, code: "ABC234" }, room()],
      [
        { type: "start", userId, roomId: "room-id" },
        room({ status: "countdown" }),
      ],
      [{ type: "kick", userId, roomId: "room-id", targetUserId }, room()],
      [{ type: "rematch", userId, roomId: "room-id" }, room()],
    ];

    for (const [expectation, snapshot] of expectations) {
      expect(roomActionApplied(expectation, snapshot)).toBe(true);
    }
    expect(
      roomActionApplied({ type: "join", userId, code: "ZZZZZZ" }, room()),
    ).toBe(false);
    expect(
      roomActionApplied({ type: "start", userId, roomId: "room-id" }, room()),
    ).toBe(false);
  });

  it.each([
    {
      name: "create",
      expectation: { type: "create", userId },
      snapshot: room(),
    },
    {
      name: "join",
      expectation: { type: "join", userId, code: "ABC234" },
      snapshot: room(),
    },
    {
      name: "start",
      expectation: { type: "start", userId, roomId: "room-id" },
      snapshot: room({ status: "countdown" }),
    },
    {
      name: "kick",
      expectation: { type: "kick", userId, roomId: "room-id", targetUserId },
      snapshot: room(),
    },
    {
      name: "rematch",
      expectation: { type: "rematch", userId, roomId: "room-id" },
      snapshot: room(),
    },
  ] satisfies Array<{
    name: string;
    expectation: RoomActionExpectation;
    snapshot: RoomState;
  }>)(
    "recovers a timed-out $name from authoritative room state",
    async ({ expectation, snapshot }) => {
      vi.useFakeTimers();
      const socket = new FakeSocket();
      let syncAck: ((result: RoomSyncAck) => void) | undefined;
      const pending = runRoomAction(
        socket,
        () => neverRoomAck(),
        () => new Promise((resolve) => (syncAck = resolve)),
        expectation,
      );

      await vi.advanceTimersByTimeAsync(ROOM_ACTION_ACK_TIMEOUT_MS);
      syncAck?.({ ok: true, snapshot });

      await expect(pending).resolves.toEqual({ kind: "recovered", snapshot });
    },
  );

  it("recovers a create completed without its acknowledgement and ignores a late acknowledgement", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    let lateActionAck:
      | ((
          result: SharedRoomActionAck<{ code: string; snapshot: RoomState }>,
        ) => void)
      | undefined;
    let syncAck: ((result: RoomSyncAck) => void) | undefined;
    const pending = runRoomAction(
      socket,
      () =>
        new Promise<SharedRoomActionAck<{ code: string; snapshot: RoomState }>>(
          (resolve) => (lateActionAck = resolve),
        ),
      () => new Promise<RoomSyncAck>((resolve) => (syncAck = resolve)),
      { type: "create", userId },
    );

    await vi.advanceTimersByTimeAsync(ROOM_ACTION_ACK_TIMEOUT_MS);
    syncAck?.({ ok: true, snapshot: room() });
    const outcome = await pending;
    lateActionAck?.({ ok: true, code: "ABC234", snapshot: room() });

    expect(outcome).toEqual({ kind: "recovered", snapshot: room() });
  });

  it("returns a clear unknown outcome when synchronization fails", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    const pending = runRoomAction(
      socket,
      () =>
        new Promise<SharedRoomActionAck<{ snapshot: RoomState }>>(
          () => undefined,
        ),
      async () => ({
        ok: false,
        code: "SERVER_BUSY",
        message: "Could not sync room state.",
      }),
      { type: "start", userId, roomId: "room-id" },
    );

    await vi.advanceTimersByTimeAsync(ROOM_ACTION_ACK_TIMEOUT_MS);
    await expect(pending).resolves.toMatchObject({
      kind: "unknown",
      snapshot: null,
      message: expect.stringContaining("Reconnect to check the room"),
    });
  });

  it("surfaces a rate-limited recovery sync without treating the action as recovered", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    const pending = runRoomAction(
      socket,
      () => neverRoomAck(),
      async () => ({
        ok: false,
        code: "RATE_LIMITED",
        message: "Room state is being requested too often.",
      }),
      { type: "start", userId, roomId: "room-id" },
    );

    await vi.advanceTimersByTimeAsync(ROOM_ACTION_ACK_TIMEOUT_MS);
    await expect(pending).resolves.toMatchObject({
      kind: "unknown",
      message: "Room state is being requested too often.",
    });
  });

  it("stops waiting on disconnect and does not retry the operation", async () => {
    const socket = new FakeSocket();
    let actionRequests = 0;
    const pending = runRoomAction(
      socket,
      () => {
        actionRequests += 1;
        return new Promise<SharedRoomActionAck<{ snapshot: RoomState }>>(
          () => undefined,
        );
      },
      () => new Promise<RoomSyncAck>(() => undefined),
      { type: "join", userId, code: "ABC234" },
    );

    socket.disconnect();
    await expect(pending).resolves.toMatchObject({ kind: "unknown" });
    expect(actionRequests).toBe(1);
  });

  it("accepts a successful explicit leave acknowledgement once", async () => {
    const socket = new FakeSocket();
    let leaveRequests = 0;
    const pending = runRoomLeave(
      socket,
      async () => {
        leaveRequests += 1;
        return { ok: true, snapshot: null };
      },
      async () => {
        throw new Error("Sync should not run after an acknowledgement.");
      },
      "room-id",
      userId,
    );

    await expect(pending).resolves.toMatchObject({
      kind: "ack",
      result: { ok: true, snapshot: null },
    });
    expect(leaveRequests).toBe(1);
  });

  it("recovers a lost leave acknowledgement after sync confirms no membership", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    let syncAck: ((result: RoomSyncAck) => void) | undefined;
    const pending = runRoomLeave(
      socket,
      () => new Promise<RoomLeaveAck>(() => undefined),
      () => new Promise((resolve) => (syncAck = resolve)),
      "room-id",
      userId,
    );

    await vi.advanceTimersByTimeAsync(ROOM_ACTION_ACK_TIMEOUT_MS);
    syncAck?.({ ok: true, snapshot: null });

    await expect(pending).resolves.toEqual({
      kind: "recovered",
      snapshot: null,
    });
  });

  it("keeps the leave outcome uncertain when sync still shows membership", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    const pending = runRoomLeave(
      socket,
      () => new Promise<RoomLeaveAck>(() => undefined),
      async () => ({ ok: true, snapshot: room() }),
      "room-id",
      userId,
    );

    await vi.advanceTimersByTimeAsync(ROOM_ACTION_ACK_TIMEOUT_MS);

    await expect(pending).resolves.toMatchObject({
      kind: "unknown",
      message: expect.stringContaining("confirm that you left"),
    });
  });

  it("surfaces a rate-limited leave recovery as uncertain", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    const pending = runRoomLeave(
      socket,
      () => new Promise<RoomLeaveAck>(() => undefined),
      async () => ({
        ok: false,
        code: "RATE_LIMITED",
        message: "Room state is being requested too often.",
      }),
      "room-id",
      userId,
    );

    await vi.advanceTimersByTimeAsync(ROOM_ACTION_ACK_TIMEOUT_MS);
    await expect(pending).resolves.toMatchObject({
      kind: "unknown",
      message: "Room state is being requested too often.",
    });
  });
});
