import { describe, expect, it } from "vitest";
import type { RoomState } from "@leap/shared";
import { initialRoomStore, reduceRoomStore } from "../socket/RoomStore.js";
import { getRoomExitRedirect, ROOM_EXIT_ROUTE } from "./roomNavigation.js";

const snapshot: RoomState = {
  roomId: "room-id",
  version: 2,
  code: "ABC234",
  hostId: "player-1",
  mode: "type-battle",
  size: 2,
  timerSeconds: 30,
  status: "results",
  players: [],
};

describe("room exit navigation", () => {
  it("replaces the room route with the exit screen after membership ends", () => {
    const ended = reduceRoomStore(
      { kind: "inRoom", snapshot },
      { type: "left", roomId: snapshot.roomId },
    );

    expect(getRoomExitRedirect("/room/ABC234/game", ended, null)).toBe(
      ROOM_EXIT_ROUTE,
    );
    expect(getRoomExitRedirect(ROOM_EXIT_ROUTE, ended, null)).toBeNull();
  });

  it("routes a stale room URL to the exit screen after a not-found response", () => {
    expect(
      getRoomExitRedirect("/room/ABC234", initialRoomStore, "ROOM_NOT_FOUND"),
    ).toBe(ROOM_EXIT_ROUTE);
  });

  it("leaves natural match results on the game route", () => {
    const results = { kind: "inRoom" as const, snapshot };
    expect(getRoomExitRedirect("/room/ABC234/game", results, null)).toBeNull();
  });

  it("does not redirect another page because an old room ended", () => {
    const ended = reduceRoomStore(
      { kind: "inRoom", snapshot },
      { type: "closed", roomId: snapshot.roomId, message: "Room ended." },
    );

    expect(getRoomExitRedirect("/leaderboard", ended, null)).toBeNull();
  });

  it.each([
    {
      name: "host kick",
      action: {
        type: "kicked" as const,
        roomId: snapshot.roomId,
        message: "Kicked",
      },
    },
    {
      name: "room closure",
      action: {
        type: "closed" as const,
        roomId: snapshot.roomId,
        message: "Room ended.",
      },
    },
  ])("routes $name through the same exit screen", ({ action }) => {
    const inRoom = { kind: "inRoom" as const, snapshot };
    const ended = reduceRoomStore(inRoom, action);

    expect(getRoomExitRedirect("/room/ABC234", ended, null)).toBe(
      ROOM_EXIT_ROUTE,
    );
  });
});
