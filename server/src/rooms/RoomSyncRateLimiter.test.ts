import { describe, expect, it } from "vitest";
import {
  ROOM_SYNC_LIMIT,
  ROOM_SYNC_WINDOW_MS,
  RoomSyncRateLimiter,
} from "./RoomSyncRateLimiter.js";

describe("RoomSyncRateLimiter", () => {
  it("allows the configured sync burst and reopens after its fixed window", () => {
    const limiter = new RoomSyncRateLimiter();

    for (let request = 0; request < ROOM_SYNC_LIMIT; request += 1)
      expect(limiter.take("user-a", 1_000)).toBe(true);
    expect(limiter.take("user-a", 1_000)).toBe(false);
    expect(limiter.take("user-a", 1_000 + ROOM_SYNC_WINDOW_MS - 1)).toBe(false);
    expect(limiter.take("user-a", 1_000 + ROOM_SYNC_WINDOW_MS)).toBe(true);
  });

  it("keeps user limits independent", () => {
    const limiter = new RoomSyncRateLimiter();

    for (let request = 0; request < ROOM_SYNC_LIMIT; request += 1)
      limiter.take("user-a", 5_000);

    expect(limiter.take("user-a", 5_000)).toBe(false);
    expect(limiter.take("user-b", 5_000)).toBe(true);
  });

  it("cleans expired windows and bounds tracked users", () => {
    const limiter = new RoomSyncRateLimiter(2);

    expect(limiter.take("user-a", 0)).toBe(true);
    expect(limiter.take("user-b", 0)).toBe(true);
    expect(limiter.take("user-c", 1)).toBe(false);
    limiter.cleanup(ROOM_SYNC_WINDOW_MS);
    expect(limiter.take("user-c", ROOM_SYNC_WINDOW_MS)).toBe(true);
  });
});
