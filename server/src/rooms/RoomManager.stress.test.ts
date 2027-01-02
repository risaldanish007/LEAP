import { describe, expect, it, vi } from "vitest";
import { ROOM_CODE_ALPHABET, type RoomCreatePayload } from "@leap/shared";
import {
  RoomManager,
  RoomManagerError,
  assertRoomInvariants,
  type RoomIdentity,
} from "./RoomManager.js";
import { TypeBattleGame } from "../games/typeBattle.js";

const options: RoomCreatePayload = {
  mode: "type-battle",
  size: 6,
  timerSeconds: 30,
};

function makeIdentity(index: number): RoomIdentity {
  return {
    userId: `10000000-0000-4000-8000-${index.toString().padStart(12, "0")}`,
    username: `Player${index}`,
    level: (index % 10) + 1,
    domain: "python-dev",
  };
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("RoomManager lifecycle stress", () => {
  // Each sequence owns its seed and fake clock so failures can be replayed alone.
  const seeds = Array.from({ length: 300 }, (_, index) => 0x51a7e + index);
  it.each(seeds)(
    "[J-05] preserves versions and clears resources after 200 operations (seed %i)",
    (initialSeed) => {
      vi.useFakeTimers();
      const infoLog = vi.spyOn(console, "info").mockImplementation(() => {});
      const random = seededRandom(initialSeed);
      const users = Array.from({ length: 8 }, (_, index) =>
        makeIdentity(index + 1),
      );
      let nextSocket = 1;
      let nextCode = 1;

      try {
        const manager = new RoomManager({
          generateCode: () => {
            let value = nextCode++;
            let code = "";
            for (let digit = 0; digit < 6; digit += 1) {
              code =
                ROOM_CODE_ALPHABET[value % ROOM_CODE_ALPHABET.length] + code;
              value = Math.floor(value / ROOM_CODE_ALPHABET.length);
            }
            return code;
          },
          codeCooldownMinutes: 0,
          reconnectGraceSeconds: 3,
          gameFactory: (_mode, events) => new TypeBattleGame(events, 7),
        });
        const sockets = new Map<string, string[]>();
        const everySocket = new Map<string, Set<string>>();
        for (const user of users) sockets.set(user.userId, []);
        for (const user of users) everySocket.set(user.userId, new Set());
        const versions = new Map<string, number>();
        manager.subscribeChanges((change) => {
          const previous = versions.get(change.roomId) ?? 0;
          if (change.version <= previous) {
            throw new Error(
              `Room version did not increase for ${change.roomId}.`,
            );
          }
          versions.set(change.roomId, change.version);
        });

        for (let operation = 0; operation < 200; operation += 1) {
          const user = users[Math.floor(random() * users.length)];
          const userSockets = sockets.get(user.userId)!;
          const roomCodes = manager.getRoomCodes();
          const code =
            roomCodes.length > 0
              ? roomCodes[Math.floor(random() * roomCodes.length)]
              : undefined;

          try {
            switch (Math.floor(random() * 10)) {
              case 0: {
                const socketId = `socket-${nextSocket++}`;
                manager.create(options, user, socketId);
                userSockets.push(socketId);
                everySocket.get(user.userId)!.add(socketId);
                break;
              }
              case 1: {
                if (!code) break;
                const socketId = `socket-${nextSocket++}`;
                manager.join(code, user, socketId);
                userSockets.push(socketId);
                everySocket.get(user.userId)!.add(socketId);
                break;
              }
              case 2:
                manager.leave(user.userId, userSockets.at(-1));
                break;
              case 3: {
                if (!code) break;
                const state = manager.getRoom(code);
                if (state) manager.kick(state.hostId, user.userId);
                break;
              }
              case 4:
                manager.start(user.userId);
                break;
              case 5:
                manager.rematch(user.userId);
                break;
              case 6: {
                const socketId = `socket-${nextSocket++}`;
                manager.connect(user, socketId);
                userSockets.push(socketId);
                everySocket.get(user.userId)!.add(socketId);
                break;
              }
              case 7: {
                const socketId = userSockets.pop();
                if (socketId) manager.disconnect(user.userId, socketId);
                break;
              }
              case 8:
                vi.advanceTimersByTime(1_000);
                break;
              case 9:
                manager.cleanupIdleRooms();
                break;
            }
          } catch (error) {
            // Invalid room actions are expected. Never swallow invariant failures.
            if (!(error instanceof RoomManagerError)) throw error;
          }

          try {
            assertRoomInvariants(manager);
          } catch (error) {
            throw new Error(
              `Invariant failed at seed ${initialSeed}, operation ${operation}: ${String(error)}`,
            );
          }
        }
        for (const user of users) manager.leave(user.userId);
        for (const user of users) {
          for (const socketId of everySocket.get(user.userId)!) {
            manager.disconnect(user.userId, socketId);
          }
        }
        assertRoomInvariants(manager);
        expect(manager.getDebugSnapshot()).toEqual({
          roomCount: 0,
          roomLookups: 0,
          socketLookups: 0,
          timers: 0,
          banSets: 0,
        });
      } finally {
        vi.clearAllTimers();
        vi.useRealTimers();
        infoLog.mockRestore();
      }
    },
  );
});
