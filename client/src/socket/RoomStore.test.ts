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

  it("[K-08] clears state for leave, kick, close, and a null sync after membership", () => {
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
});
