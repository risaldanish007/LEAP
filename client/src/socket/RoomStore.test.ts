import { describe, expect, it } from "vitest";
import type { RoomState } from "@leap/shared";
import { initialRoomStore, reduceRoomStore } from "./RoomStore.js";

const snapshot = (roomId: string, version: number): RoomState => ({
  roomId,
  version,
  code: "ABC234",
  hostId: "10000000-0000-4000-8000-000000000001",
  mode: "type-battle",
  size: 2,
  timerSeconds: 30,
  status: "lobby",
  players: [],
});

describe("RoomStore reducer", () => {
  it("[K-02] keeps room state in a pure none, inRoom, or ended reducer", () => {
    const state = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: snapshot("10000000-0000-4000-8000-000000000001", 1),
    });
    expect(state.kind).toBe("inRoom");
    expect(reduceRoomStore(state, { type: "clear" })).toEqual({ kind: "none" });
  });

  it("[K-03] ignores stale versions and snapshots for a different occupied room", () => {
    const current = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: snapshot("10000000-0000-4000-8000-000000000001", 4),
    });
    expect(
      reduceRoomStore(current, {
        type: "snapshot",
        snapshot: snapshot("10000000-0000-4000-8000-000000000001", 4),
      }),
    ).toBe(current);
    expect(
      reduceRoomStore(current, {
        type: "snapshot",
        snapshot: snapshot("10000000-0000-4000-8000-000000000002", 1),
      }),
    ).toBe(current);
  });

  it("[K-08] records leave, kick, close, and a null sync as ended state", () => {
    const inRoom = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: snapshot("10000000-0000-4000-8000-000000000001", 1),
    });
    expect(
      reduceRoomStore(inRoom, {
        type: "left",
        roomId: "10000000-0000-4000-8000-000000000001",
      }),
    ).toMatchObject({ kind: "ended", message: "You left the room." });
    expect(
      reduceRoomStore(inRoom, {
        type: "kicked",
        roomId: "10000000-0000-4000-8000-000000000001",
        message: "Kicked",
      }),
    ).toMatchObject({ kind: "ended", message: "Kicked" });
    expect(
      reduceRoomStore(inRoom, {
        type: "closed",
        roomId: "10000000-0000-4000-8000-000000000001",
        message: "Room ended.",
      }),
    ).toMatchObject({ kind: "ended", message: "Room ended." });
    expect(
      reduceRoomStore(inRoom, {
        type: "sync",
        snapshot: null,
        previouslyInRoom: true,
      }),
    ).toMatchObject({ kind: "ended", message: "Room ended." });
  });

  it("[K-09] ignores stale snapshots and duplicate end events after a room ends", () => {
    const roomId = "10000000-0000-4000-8000-000000000001";
    const inRoom = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: snapshot(roomId, 1),
    });
    const ended = reduceRoomStore(inRoom, { type: "left", roomId });

    expect(reduceRoomStore(ended, { type: "left", roomId })).toBe(ended);
    expect(
      reduceRoomStore(ended, {
        type: "snapshot",
        snapshot: snapshot(roomId, 2),
      }),
    ).toBe(ended);
    expect(
      reduceRoomStore(ended, {
        type: "closed",
        roomId,
        message: "Room ended.",
      }),
    ).toBe(ended);
  });

  it("[K-10] keeps the exit state while ignoring delayed room snapshots", () => {
    const roomId = "10000000-0000-4000-8000-000000000001";
    const inRoom = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: snapshot(roomId, 1),
    });
    const ended = reduceRoomStore(inRoom, { type: "left", roomId });
    expect(ended).toMatchObject({
      kind: "ended",
      roomId,
      code: "ABC234",
      message: "You left the room.",
    });
    expect(
      reduceRoomStore(ended, {
        type: "snapshot",
        snapshot: snapshot(roomId, 2),
      }),
    ).toBe(ended);
  });

  it("keeps a stale invite-code exit state after refresh-time join failure", () => {
    const ended = reduceRoomStore(initialRoomStore, {
      type: "ended",
      roomId: null,
      code: "ABC234",
      message: "Room ended.",
    });

    expect(
      reduceRoomStore(ended, {
        type: "snapshot",
        snapshot: snapshot("late-room-id", 1),
      }),
    ).toBe(ended);
  });

  it("ignores an exit signal for a different active room", () => {
    const activeSnapshot = {
      ...snapshot("active-room-id", 1),
      code: "DEF456",
    };
    const active = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: activeSnapshot,
    });

    expect(
      reduceRoomStore(active, {
        type: "ended",
        roomId: null,
        code: "ABC234",
        message: "Room ended.",
      }),
    ).toBe(active);
  });

  it("accepts an acknowledged rejoin after an ended state and keeps older snapshots blocked", () => {
    const roomId = "10000000-0000-4000-8000-000000000001";
    const firstMembership = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: snapshot(roomId, 2),
    });
    const ended = reduceRoomStore(firstMembership, {
      type: "left",
      roomId,
    });

    expect(ended).toMatchObject({ kind: "ended", version: 2 });
    expect(
      reduceRoomStore(ended, {
        type: "snapshot",
        snapshot: snapshot(roomId, 4),
      }),
    ).toBe(ended);

    const rejoined = reduceRoomStore(ended, {
      type: "joined",
      snapshot: snapshot(roomId, 4),
    });
    expect(rejoined).toMatchObject({
      kind: "inRoom",
      snapshot: { roomId, code: "ABC234", version: 4 },
    });
    expect(
      reduceRoomStore(rejoined, {
        type: "snapshot",
        snapshot: snapshot(roomId, 3),
      }),
    ).toBe(rejoined);
  });

  it("accepts a confirmed join to another room after a prior room ended", () => {
    const first = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: snapshot("old-room", 5),
    });
    const ended = reduceRoomStore(first, { type: "left", roomId: "old-room" });
    const otherRoom = { ...snapshot("new-room", 1), code: "DEF456" };

    expect(
      reduceRoomStore(ended, { type: "joined", snapshot: otherRoom }),
    ).toMatchObject({
      kind: "inRoom",
      snapshot: { roomId: "new-room", code: "DEF456", version: 1 },
    });
  });

  it("rejects an acknowledged join snapshot that predates the ended membership", () => {
    const roomId = "10000000-0000-4000-8000-000000000001";
    const active = reduceRoomStore(initialRoomStore, {
      type: "snapshot",
      snapshot: snapshot(roomId, 4),
    });
    const ended = reduceRoomStore(active, { type: "left", roomId });

    expect(
      reduceRoomStore(ended, {
        type: "joined",
        snapshot: snapshot(roomId, 4),
      }),
    ).toBe(ended);
  });
});
