import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GAME_COUNTDOWN_SECONDS,
  gameProgressSchema,
  gameTextSchema,
  type GameProgressRequest,
} from "@leap/shared";
import { MathDuelGame } from "../games/mathDuel.js";
import type { MatchSaveInput } from "../games/saveMatch.js";
import { TypeBattleGame } from "../games/typeBattle.js";
import { RoomManager, type RoomIdentity } from "./RoomManager.js";

const host: RoomIdentity = {
  userId: "10000000-0000-4000-8000-000000000001",
  username: "Host",
  level: 1,
  domain: "mern",
};
const guest = {
  ...host,
  userId: "10000000-0000-4000-8000-000000000002",
  username: "Guest",
};
const countdownMs = GAME_COUNTDOWN_SECONDS * 1000;

function setup() {
  let seed = 0;
  const saves: MatchSaveInput[] = [];
  const manager = new RoomManager({
    gameFactory: (mode, events) =>
      mode === "math-duel"
        ? new MathDuelGame(events, 1)
        : new TypeBattleGame(events, ++seed),
    saveMatch: async (input) => {
      saves.push(input);
      return { xpSaved: false, players: [] };
    },
  });
  const { code, roomId } = manager.create(
    { mode: "type-battle", size: 2, timerSeconds: 30 },
    host,
    "host",
  );
  manager.join(code, guest, "guest");
  const view = () => manager.getGameView(guest.userId)!;
  const progress = () => gameProgressSchema.parse(view().progress).players;
  const send = (packet: GameProgressRequest) =>
    manager.gameProgress(guest.userId, packet);
  return { manager, saves, code, roomId, view, progress, send };
}

describe("Type Battle match isolation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("starts clean through 100 immediate rematches with delayed input and reconnects", async () => {
    const { manager, saves, code, view, progress, send } = setup();
    const ids = new Set<string>();
    let previous: GameProgressRequest | undefined;
    let previousText = "";
    for (let round = 0; round <= 100; round++) {
      if (previous) manager.rematch(host.userId, previous.matchId);
      const startsAt = Date.now() + countdownMs;
      const matchId = manager.start(host.userId).matchId!;
      expect(ids.has(matchId)).toBe(false);
      ids.add(matchId);
      expect(manager.getGameEndForUser(guest.userId)).toBeNull();
      expect(view().countdown).toMatchObject({ startsAt, durationSeconds: 30 });
      expect(view().text).toBeUndefined();
      expect(manager.getDebugSnapshot().timers).toBe(1);
      if (previous) send(previous);
      vi.advanceTimersByTime(countdownMs - 1);
      if (round % 2 === 0) {
        manager.disconnect(guest.userId, "guest");
        vi.advanceTimersByTime(1);
        expect(manager.reconnect(guest, "guest")).toMatchObject({
          matchId,
          status: "playing",
        });
      } else vi.advanceTimersByTime(1);
      const opening = gameTextSchema.parse(view().text);
      expect(opening.startIndex).toBe(0);
      expect(opening.text).not.toBe(previousText);
      expect(manager.getGameView(host.userId)?.text).toEqual(opening);
      previousText = opening.text;
      expect(progress()).toEqual(
        [host, guest].map(({ userId }) => ({
          userId,
          correctChars: 0,
          wpm: 0,
        })),
      );

      // Deliver the old count when it would pass both speed and text limits.
      const delay = 8_000 + ((round * 137) % 4_000);
      vi.advanceTimersByTime(delay);
      if (previous) send(previous);
      expect(progress()[1]).toMatchObject({ correctChars: 0, wpm: 0 });
      const correctChars = 115 + (round % 50);
      const packet = { matchId, correctChars };
      send(packet);
      const wpm = (correctChars * 12) / 30;
      const expected = { userId: guest.userId, correctChars, wpm };
      expect(progress()[1]).toEqual(expected);
      const beforeReconnect = view();
      manager.disconnect(guest.userId, "guest");
      manager.reconnect(guest, "guest");
      expect(view()).toEqual(beforeReconnect);
      if (previous) send(previous);
      vi.advanceTimersByTime(30_000 - delay - 1);
      expect(manager.getRoom(code)?.status).toBe("playing");
      if (round % 3 === 0) manager.disconnect(guest.userId, "guest");
      await vi.advanceTimersByTimeAsync(1);
      if (round % 3 === 0) manager.reconnect(guest, "guest");
      expect(manager.getRoom(code)?.status).toBe("results");
      expect(saves).toHaveLength(round + 1);
      expect(saves[round]).toMatchObject({
        matchId,
        durationSeconds: 30,
        players: [
          { userId: guest.userId, score: correctChars, wpm, forfeited: false },
          { userId: host.userId, score: 0, wpm: 0 },
        ],
      });
      previous = packet;
    }
  });

  it("rejects old typing and answer events after Change Game and a new duration", async () => {
    const { manager, saves, code, roomId, view, progress, send } = setup();
    const first = manager.start(host.userId);
    vi.advanceTimersByTime(countdownMs + 10_000);
    const previous = { matchId: first.matchId!, correctChars: 160 };
    send(previous);
    await vi.advanceTimersByTimeAsync(20_000);
    manager.changeGame(host.userId, {
      roomId,
      version: manager.getRoom(code)!.version,
      mode: "math-duel",
      timerSeconds: 30,
    });
    const duel = manager.start(host.userId);
    await vi.advanceTimersByTimeAsync(countdownMs + 30_000);
    manager.changeGame(host.userId, {
      roomId,
      version: manager.getRoom(code)!.version,
      mode: "type-battle",
      timerSeconds: 60,
    });
    const matchId = manager.start(host.userId).matchId!;
    vi.advanceTimersByTime(countdownMs + 10_000);
    expect(view().countdown).toMatchObject({ durationSeconds: 60 });
    send(previous);
    manager.gameAnswer(guest.userId, { matchId: duel.matchId, text: "42" });
    manager.gameAnswer(guest.userId, { text: "late answer" });
    expect(progress()[1]).toMatchObject({ correctChars: 0, wpm: 0 });
    send({ matchId, correctChars: 45 });
    await vi.advanceTimersByTimeAsync(50_000);
    expect(saves[2]).toMatchObject({
      matchId,
      durationSeconds: 60,
      players: [
        { score: 45, wpm: 9 },
        { score: 0, wpm: 0 },
      ],
    });
  });
});
