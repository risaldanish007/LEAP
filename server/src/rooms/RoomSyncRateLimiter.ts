export const ROOM_SYNC_LIMIT = 20;
export const ROOM_SYNC_WINDOW_MS = 10_000;
const MAX_TRACKED_USERS = 10_000;

interface UserWindow {
  windowStartedAt: number;
  requestCount: number;
}

/** Keeps room sync limits shared across a user's tabs and reconnects. */
export class RoomSyncRateLimiter {
  private readonly windows = new Map<string, UserWindow>();

  constructor(private readonly maxTrackedUsers = MAX_TRACKED_USERS) {}

  take(userId: string, now = Date.now()): boolean {
    const current = this.windows.get(userId);
    if (current) {
      if (now - current.windowStartedAt >= ROOM_SYNC_WINDOW_MS) {
        current.windowStartedAt = now;
        current.requestCount = 1;
        return true;
      }
      if (current.requestCount >= ROOM_SYNC_LIMIT) return false;
      current.requestCount += 1;
      return true;
    }

    if (this.windows.size >= this.maxTrackedUsers) {
      this.removeExpired(now);
      if (this.windows.size >= this.maxTrackedUsers) return false;
    }
    this.windows.set(userId, { windowStartedAt: now, requestCount: 1 });
    return true;
  }

  cleanup(now = Date.now()): void {
    this.removeExpired(now);
  }

  private removeExpired(now: number): void {
    for (const [userId, state] of this.windows) {
      if (now - state.windowStartedAt >= ROOM_SYNC_WINDOW_MS)
        this.windows.delete(userId);
    }
  }
}
