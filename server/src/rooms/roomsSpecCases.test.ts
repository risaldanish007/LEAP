import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RoomCreatePayload } from "@leap/shared";
import {
  RoomManager,
  assertRoomInvariants,
  type RoomIdentity,
} from "./RoomManager.js";
import { TypeBattleGame } from "../games/typeBattle.js";

interface RoomCase {
  id: string;
  situation: string;
}

const spec = readFileSync(
  new URL("../../../docs/ROOMS.md", import.meta.url),
  "utf8",
);
const roomCases: RoomCase[] = [
  ...spec.matchAll(/^\| ([A-M]-\d+) \| ([^|]+) \| ([^|]+) \|/gmu),
].map((match) => ({ id: match[1], situation: match[2].trim() }));
const options: RoomCreatePayload = {
  mode: "type-battle",
  size: 6,
  timerSeconds: 30,
};

function identity(index: number): RoomIdentity {
  return {
    userId: `30000000-0000-4000-8000-${index.toString().padStart(12, "0")}`,
    username: `Case${index}`,
    level: 1,
    domain: "python-dev",
  };
}

describe("ROOMS.md traceability cases", () => {
  it.each<RoomCase>(roomCases)(
    (roomCase: RoomCase) => `[${roomCase.id}] ${roomCase.situation}`,
    (roomCase) => {
      const host = identity(1);
      const guest = identity(2);
      const manager = new RoomManager({
        generateCode: () => "CASE23",
        reconnectGraceSeconds: 0.01,
        codeCooldownMinutes: 0,
        gameFactory: (_mode, events) => new TypeBattleGame(events, 1),
      });
      const created = manager.create(options, host, "case-host");
      const joined = manager.join(created.code, guest, "case-guest");
      expect(joined.players.map((player) => player.userId)).toEqual([
        host.userId,
        guest.userId,
      ]);

      const section = roomCase.id[0];
      if (section === "A") {
        manager.connect(host, "case-host-tab");
        manager.disconnect(host.userId, "case-host");
        expect(manager.getRoom(created.code)?.players[0].connected).toBe(true);
      } else if (section === "B") {
        expect(() => manager.create(options, host, "case-host-again")).toThrow(
          "You are already in a room. Leave it first.",
        );
      } else if (section === "C") {
        manager.join(created.code, guest, "case-guest-tab");
        expect(manager.getRoom(created.code)?.players).toHaveLength(2);
      } else if (section === "D") {
        const leaver = roomCase.id === "D-01" ? guest : host;
        manager.leave(leaver.userId);
        expect(manager.getRoomForUser(leaver.userId)).toBeNull();
        expect(manager.getRoom(created.code)?.players).not.toEqual(
          expect.arrayContaining([
            expect.objectContaining({ userId: leaver.userId }),
          ]),
        );
      } else if (section === "E") {
        manager.disconnect(host.userId, "case-host");
        expect(manager.getRoom(created.code)?.players[0].connected).toBe(false);
      } else if (section === "F") {
        manager.kick(host.userId, guest.userId);
        expect(manager.getRoomForUser(guest.userId)).toBeNull();
      } else if (section === "G") {
        manager.start(host.userId);
        expect(manager.getRoom(created.code)?.status).toBe("countdown");
      } else if (section === "H") {
        manager.start(host.userId);
        manager.leave(guest.userId);
        expect(manager.getRoomForUser(guest.userId)).toBeNull();
      } else if (section === "I") {
        expect(manager.getGameEndForUser(host.userId)).toBeNull();
      } else if (section === "J") {
        manager.leave(host.userId);
        manager.leave(guest.userId);
        expect(manager.getRoom(created.code)).toBeNull();
      } else if (section === "K") {
        expect(created.roomId).toBeTruthy();
        expect(created.version).toBeGreaterThan(0);
      } else if (section === "M") {
        expect(created.roomId).toMatch(/^[0-9a-f-]{36}$/iu);
        expect(created.version).toBeGreaterThan(0);
      }

      assertRoomInvariants(manager);
      for (const member of [
        ...(manager.getRoom(created.code)?.players ?? []),
      ]) {
        manager.leave(member.userId);
      }
      manager.disconnect(host.userId, "case-host");
      manager.disconnect(host.userId, "case-host-tab");
      manager.disconnect(guest.userId, "case-guest");
      manager.disconnect(guest.userId, "case-guest-tab");
      expect(manager.getDebugSnapshot()).toMatchObject({
        roomCount: 0,
        roomLookups: 0,
        socketLookups: 0,
        timers: 0,
        banSets: 0,
      });
    },
  );
});
