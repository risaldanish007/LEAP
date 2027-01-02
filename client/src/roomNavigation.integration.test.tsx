// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import type { RoomState } from "@leap/shared";
import { SOCKET_EVENTS } from "@leap/shared";
import { App } from "./App.js";

const { authState, nextSnapshot, sockets } = vi.hoisted(() => ({
  authState: { current: null as null | Record<string, unknown> },
  nextSnapshot: { current: null as unknown },
  sockets: {
    current: [] as Array<{
      snapshot: unknown;
      connect: () => unknown;
      disconnect: () => unknown;
      emitFromServer: (event: string, payload: unknown) => void;
    }>,
  },
}));

vi.mock("./auth/AuthContext.js", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => authState.current,
}));

vi.mock("socket.io-client", () => ({
  io: () => {
    const socket = new FakeSocket(nextSnapshot.current as RoomState | null);
    nextSnapshot.current = null;
    sockets.current.push(socket);
    return socket;
  },
}));

vi.mock("./lib/supabase.js", () => ({
  supabase: { auth: {} },
}));

class FakeSocket {
  connected = false;
  emit = vi.fn();
  auth: Record<string, string> = {};
  private listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  constructor(public snapshot: RoomState | null) {}

  on(event: string, listener: (...args: unknown[]) => void): this {
    const handlers = this.listeners.get(event) ?? new Set();
    handlers.add(listener);
    this.listeners.set(event, handlers);
    return this;
  }

  once(event: string, listener: (...args: unknown[]) => void): this {
    const wrapped = (...args: unknown[]) => {
      this.off(event, wrapped);
      listener(...args);
    };
    return this.on(event, wrapped);
  }

  off(event: string, listener: (...args: unknown[]) => void): this {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  connect(): this {
    this.connected = true;
    this.emitLocal("connect");
    return this;
  }

  disconnect(): this {
    this.connected = false;
    this.emitLocal("disconnect");
    return this;
  }

  timeout(): this {
    return this;
  }

  emitWithAck(event: string): Promise<unknown> {
    if (event === SOCKET_EVENTS.roomSync)
      return Promise.resolve({ ok: true, snapshot: this.snapshot });
    if (event === SOCKET_EVENTS.roomJoin)
      return Promise.resolve({ ok: true, snapshot: this.snapshot });
    if (event === SOCKET_EVENTS.roomLeave) {
      this.snapshot = null;
      return Promise.resolve({ ok: true, snapshot: null });
    }
    return Promise.resolve({
      ok: false,
      code: "SERVER_BUSY",
      message: "Unexpected test socket action.",
    });
  }

  emitFromServer(event: string, payload: unknown, matchId?: string): void {
    this.emitLocal(event, payload, matchId);
  }

  private emitLocal(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }
}

const userId = "10000000-0000-4000-8000-000000000001";
const matchId = "30000000-0000-4000-8000-000000000001";

function room(
  code = "ABC234",
  status: RoomState["status"] = "lobby",
): RoomState {
  return {
    roomId: `room-${code}`,
    matchId: status === "lobby" ? undefined : matchId,
    version: 1,
    code,
    hostId: userId,
    mode: "type-battle",
    size: 2,
    timerSeconds: 30,
    status,
    players: [
      {
        userId,
        username: "ArenaPlayer",
        level: 1,
        domain: "python-dev",
        isHost: true,
        connected: true,
        forfeited: false,
      },
    ],
  };
}

function roomWithGuest(version: number): RoomState {
  return {
    ...room(),
    version,
    players: [
      ...room().players,
      {
        userId: "20000000-0000-4000-8000-000000000002",
        username: "GuestPlayer",
        level: 3,
        domain: "python-dev",
        isHost: false,
        connected: true,
        forfeited: false,
      },
    ],
  };
}

function authenticatedUser(): void {
  authState.current = {
    session: {
      access_token: "test-token",
      user: { id: userId, email_confirmed_at: "2026-01-01T00:00:00Z" },
    },
    profile: {
      id: userId,
      username: "ArenaPlayer",
      domain: "python-dev",
      domain_changed_at: null,
      xp: 0,
      level: 1,
      best_wpm: 0,
      featured_badges: [],
      role: "player",
      created_at: "2026-01-01T00:00:00Z",
    },
    loading: false,
    emailVerified: true,
    error: null,
    refreshProfile: vi.fn(async () => undefined),
    refreshSession: vi.fn(async () => undefined),
    setProfile: vi.fn(),
  };
}

function openAt(path: string, activeRoom: RoomState | null): FakeSocket {
  window.history.pushState(null, "", path);
  nextSnapshot.current = activeRoom;
  render(<App />);
  const socket = sockets.current.at(-1) as FakeSocket | undefined;
  if (!socket) throw new Error("SocketProvider did not create its socket.");
  return socket;
}

async function expectPath(path: string): Promise<void> {
  await waitFor(() => expect(window.location.pathname).toBe(path));
}

async function openRemoveDialog() {
  const lobby = roomWithGuest(2);
  const socket = openAt("/room/ABC234", lobby);
  const trigger = await screen.findByRole("button", {
    name: "Remove GuestPlayer",
  });
  const dialog = document.querySelector<HTMLDialogElement>(
    ".lobby-remove-dialog",
  )!;
  // jsdom doesn't implement the browser's modal dialog methods.
  dialog.showModal = () => dialog.setAttribute("open", "");
  dialog.close = () => dialog.removeAttribute("open");
  const action = vi.spyOn(socket, "emitWithAck");
  fireEvent.click(trigger);
  return { socket, action, trigger, dialog, guest: lobby.players[1]! };
}

beforeEach(() => {
  window.sessionStorage.clear();
  authState.current = null;
  sockets.current = [];
  nextSnapshot.current = null;
  window.history.replaceState(null, "", "/");
  window.matchMedia = (query) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) as MediaQueryList;
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  authenticatedUser();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("rendered room navigation", () => {
  it("shows the owner profile skeleton while auth profile data is loading", () => {
    authState.current = {
      ...authState.current,
      profile: null,
      loading: true,
    };
    window.history.pushState(null, "", "/profile");
    render(<App />);

    expect(
      screen.getByRole("status", { name: "Loading profile" }),
    ).toBeTruthy();
    expect(document.querySelector(".profile-skeleton-avatar")).not.toBeNull();
    expect(document.querySelector(".profile-skeleton-xp")).not.toBeNull();
    expect(
      document.querySelectorAll(".profile-skeleton-stat-value"),
    ).toHaveLength(4);
    expect(document.body.textContent).not.toContain("ArenaPlayer");
  });

  it("shows a public profile skeleton without owner-only placeholders", () => {
    authState.current = {
      ...authState.current,
      profile: null,
      loading: true,
    };
    window.history.pushState(null, "", "/profile/PublicPlayer");
    render(<App />);

    expect(
      screen.getByRole("status", { name: "Loading profile" }),
    ).toBeTruthy();
    expect(document.querySelector(".profile-stats-public")).not.toBeNull();
    expect(document.querySelector(".profile-skeleton-xp")).toBeNull();
    expect(
      document.querySelectorAll(".profile-skeleton-stat-value"),
    ).toHaveLength(3);
    expect(document.body.textContent).not.toContain("PublicPlayer");
  });

  it("does not hydrate a new match from untagged progress arriving before room sync", async () => {
    const current = room("ABC234", "playing");
    const socket = openAt("/room/ABC234/game", current);
    act(() => {
      socket.emitFromServer(SOCKET_EVENTS.gameProgress, {
        players: [{ userId, correctChars: 8, wpm: 3.2 }],
        leaderId: userId,
      });
    });
    await screen.findByRole("region", { name: "Type Battle arena" });
    act(() =>
      socket.emitFromServer(
        SOCKET_EVENTS.gameText,
        {
          startIndex: 0,
          text: "new stream ",
        },
        current.matchId,
      ),
    );
    expect(document.querySelector(".is-current")?.textContent).toBe("n");
    expect(
      document.querySelector(".type-battle-stat strong")?.textContent,
    ).toBe("0");
  });

  it("resets the three-line stream and pending input while staying on the game route", async () => {
    const first = room("ABC234", "playing");
    const socket = openAt("/room/ABC234/game", first);
    await screen.findByRole("region", { name: "Type Battle arena" });
    vi.useFakeTimers();
    // jsdom has no layout. Model three lines, four characters per line.
    const rects = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        if (this.matches(".type-battle-stream"))
          return new DOMRect(0, 0, 100, 60);
        const chars = Array.from(
          document.querySelectorAll(".type-battle-character"),
        );
        return new DOMRect(0, Math.floor(chars.indexOf(this) / 4) * 20, 10, 20);
      });
    const progress = {
      players: [{ userId, correctChars: 8, wpm: 3.2 }],
      leaderId: userId,
    };
    const oldText = { startIndex: 0, text: "old old old " };
    const end = { xpSaved: false, results: [] };
    const lines = () =>
      document.querySelector<HTMLElement>(".type-battle-lines")!;
    const stats = () =>
      Array.from(
        document.querySelectorAll(".type-battle-stat strong"),
        (node) => node.textContent,
      );
    try {
      act(() => {
        socket.emitFromServer(SOCKET_EVENTS.gameText, oldText, matchId);
        socket.emitFromServer(SOCKET_EVENTS.gameProgress, progress, matchId);
      });
      expect(lines().style.transform).toBe("translateY(-20px)");
      fireEvent.keyDown(lines(), { key: "o" });
      fireEvent.keyDown(lines(), { key: "x" });
      expect(stats()[1]).toBe("90%");
      // Leave a progress timeout and wrong-key flash pending at completion.
      act(() => {
        socket.emitFromServer(SOCKET_EVENTS.roomState, {
          ...first,
          status: "results",
          version: 2,
        });
        socket.emitFromServer(SOCKET_EVENTS.gameEnd, end, matchId);
        socket.emitFromServer(SOCKET_EVENTS.roomState, {
          ...first,
          status: "lobby",
          version: 3,
        });
      });
      expect(screen.getByRole("heading", { name: "Results" })).toBeTruthy();
      const second = {
        ...first,
        matchId: "30000000-0000-4000-8000-000000000002",
        version: 5,
      };
      const startsAt = Date.now() + 3000;
      act(() => {
        socket.emitFromServer(SOCKET_EVENTS.roomState, {
          ...second,
          status: "countdown",
          version: 4,
        });
        socket.emitFromServer(
          SOCKET_EVENTS.gameCountdown,
          { startsAt, serverNow: Date.now(), durationSeconds: 30 },
          second.matchId,
        );
      });
      expect(stats()).toEqual(["0", "100%", "3"]);
      act(() => vi.advanceTimersByTime(3000));
      act(() => {
        socket.emitFromServer(SOCKET_EVENTS.roomState, second);
        socket.emitFromServer(
          SOCKET_EVENTS.gameText,
          { startIndex: 0, text: "new new new " },
          second.matchId,
        );
        socket.emitFromServer(SOCKET_EVENTS.gameText, oldText, matchId);
        socket.emitFromServer(
          SOCKET_EVENTS.gameText,
          { startIndex: oldText.text.length, text: "stale chunk " },
          matchId,
        );
        socket.emitFromServer(SOCKET_EVENTS.gameProgress, progress, matchId);
        socket.emitFromServer(
          SOCKET_EVENTS.gameCountdown,
          { startsAt: 0, serverNow: Date.now(), durationSeconds: 30 },
          matchId,
        );
        socket.emitFromServer(SOCKET_EVENTS.gameEnd, end, matchId);
        socket.emitFromServer(SOCKET_EVENTS.roomState, first);
      });
      act(() => vi.advanceTimersByTime(200));
      expect(stats()).toEqual(["0", "100%", "0:30"]);
      expect(lines().style.transform).toBe("");
      expect(lines().textContent).toBe("new new new ");
      expect(lines().querySelector(".is-current")?.textContent).toBe("n");
      expect(lines().querySelector(".is-correct, .is-wrong")).toBeNull();
      expect(socket.emit).not.toHaveBeenCalled();
      fireEvent.keyDown(lines(), { key: "n" });
      act(() => vi.advanceTimersByTime(150));
      expect(socket.emit).toHaveBeenCalledExactlyOnceWith(
        SOCKET_EVENTS.gameProgress,
        { matchId: second.matchId, correctChars: 1 },
      );
    } finally {
      rects.mockRestore();
      vi.useRealTimers();
    }
  });

  it("updates the Type Battle leader name and leaves ties blank", async () => {
    const socket = openAt("/room/ABC234/game", {
      ...roomWithGuest(1),
      matchId,
      status: "playing",
    });

    expect(
      await screen.findByRole("region", { name: "Type Battle arena" }),
    ).toBeTruthy();
    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameProgress,
        {
          players: [
            { userId, correctChars: 5, wpm: 10 },
            {
              userId: "20000000-0000-4000-8000-000000000002",
              correctChars: 3,
              wpm: 6,
            },
          ],
          leaderId: userId,
        },
        matchId,
      );
    });

    expect(
      document.querySelector(".type-battle-leader")?.textContent?.trim(),
    ).toBe("Leader ArenaPlayer");

    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameProgress,
        {
          players: [
            { userId, correctChars: 6, wpm: 12 },
            {
              userId: "20000000-0000-4000-8000-000000000002",
              correctChars: 8,
              wpm: 16,
            },
          ],
          leaderId: "20000000-0000-4000-8000-000000000002",
        },
        matchId,
      );
    });

    expect(
      document.querySelector(".type-battle-leader")?.textContent?.trim(),
    ).toBe("Leader GuestPlayer");

    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameProgress,
        {
          players: [
            { userId, correctChars: 8, wpm: 16 },
            {
              userId: "20000000-0000-4000-8000-000000000002",
              correctChars: 8,
              wpm: 16,
            },
          ],
          leaderId: userId,
        },
        matchId,
      );
    });

    expect(
      document.querySelector(".type-battle-leader")?.textContent?.trim(),
    ).toBe("");
  });

  it("focuses the Type Battle typing area when the server stream is ready", async () => {
    const socket = openAt("/room/ABC234/game", room("ABC234", "playing"));
    await screen.findByRole("region", { name: "Type Battle arena" });
    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameText,
        {
          startIndex: 0,
          text: "actual stream ",
        },
        matchId,
      );
    });

    const typingArea = await screen.findByLabelText(
      "Typing area. Type the highlighted stream. Wrong keys do not advance progress.",
    );
    await waitFor(() => expect(document.activeElement).toBe(typingArea));
    fireEvent.blur(typingArea, { relatedTarget: document.body });
    await waitFor(() => expect(document.activeElement).toBe(typingArea));

    fireEvent.keyDown(typingArea, { key: "a" });
    expect(
      typingArea.querySelector(".type-battle-character.is-correct"),
    ).not.toBeNull();
  });

  it("keeps the Type Battle countdown overlay until the server stream is ready", async () => {
    const socket = openAt("/room/ABC234/game", room("ABC234", "countdown"));
    await screen.findByRole("region", { name: "Type Battle arena" });
    const countdownStart = Date.now() + 3000;
    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameCountdown,
        {
          startsAt: countdownStart,
          serverNow: Date.now(),
          durationSeconds: 30,
        },
        matchId,
      );
    });

    await waitFor(() => {
      expect(
        document.querySelector(".type-battle-countdown-value")?.textContent,
      ).toBe("3");
    });
    expect(
      document.querySelector(".type-battle-countdown-overlay"),
    ).not.toBeNull();

    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameCountdown,
        {
          startsAt: countdownStart,
          serverNow: countdownStart,
          durationSeconds: 30,
        },
        matchId,
      );
      socket.emitFromServer(SOCKET_EVENTS.roomState, {
        ...room("ABC234", "playing"),
        version: 2,
      });
    });

    await waitFor(() => {
      expect(
        document.querySelector(".type-battle-countdown-value")?.textContent,
      ).toBe("Loading stream...");
    });

    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameText,
        {
          startIndex: 0,
          text: "server stream ",
        },
        matchId,
      );
    });
    await waitFor(() => {
      expect(
        document.querySelector(".type-battle-countdown-overlay"),
      ).toBeNull();
      expect(document.activeElement?.getAttribute("aria-label")).toContain(
        "Typing area",
      );
    });
    expect(document.body.textContent).not.toContain("START");
  });

  it("restores the typing area without replaying a countdown on reconnect", async () => {
    const countdownStart = Date.now() - 1000;
    window.sessionStorage.setItem(
      `leap:type-battle-countdown:room-ABC234:${userId}`,
      String(countdownStart),
    );
    const socket = openAt("/room/ABC234/game", room("ABC234", "playing"));
    await screen.findByRole("region", { name: "Type Battle arena" });
    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameCountdown,
        {
          startsAt: countdownStart,
          serverNow: Date.now(),
          durationSeconds: 30,
        },
        matchId,
      );
      socket.emitFromServer(
        SOCKET_EVENTS.gameText,
        {
          startIndex: 0,
          text: "resumed stream ",
        },
        matchId,
      );
    });

    await waitFor(() => {
      expect(
        document.querySelector(".type-battle-countdown-overlay"),
      ).toBeNull();
      expect(document.activeElement?.getAttribute("aria-label")).toContain(
        "Typing area",
      );
    });
  });

  it("opens Type Battle setup from the full Arena card", async () => {
    openAt("/", null);

    fireEvent.click(screen.getByRole("link", { name: "Play Type Battle" }));

    await expectPath("/rooms/create");
    expect(window.location.search).toBe("?mode=type-battle");
    expect(
      await screen.findByRole("heading", { name: "Create Room" }),
    ).toBeTruthy();
    const quiz = screen.getByRole("button", { name: /CS Quiz/i });
    const typing = screen.getByRole("button", { name: /Type Battle/i });
    const geekCode = screen.getByRole("button", { name: /Geek Code/i });
    const math = screen.getByRole("button", { name: /Math Duel/i });
    const durationOptions = Array.from(
      screen
        .getByRole("group", { name: "Duration" })
        .querySelectorAll("button"),
    );
    expect(quiz.hasAttribute("disabled")).toBe(false);
    expect(typing.getAttribute("aria-pressed")).toBe("true");
    expect(geekCode.hasAttribute("disabled")).toBe(true);
    expect(math.hasAttribute("disabled")).toBe(false);
    expect(durationOptions.map((option) => option.disabled)).toEqual([
      false,
      false,
      false,
    ]);
    fireEvent.click(quiz);
    expect(quiz.getAttribute("aria-pressed")).toBe("true");
    expect(typing.getAttribute("aria-pressed")).toBe("false");
    expect(durationOptions.map((option) => option.disabled)).toEqual([
      true,
      true,
      true,
    ]);
    fireEvent.click(screen.getByRole("button", { name: "30s" }));
    expect(
      screen.getByRole("button", { name: "60s" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(typing);
    expect(durationOptions.map((option) => option.disabled)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("updates the host roster from an authoritative leave snapshot and ignores an older snapshot", async () => {
    const socket = openAt("/room/ABC234", roomWithGuest(2));

    expect(
      await screen.findByRole("heading", { name: "Room ABC234" }),
    ).toBeTruthy();
    expect(screen.getByText("GuestPlayer")).toBeTruthy();
    expect(screen.getByText(/Level 3/)).toBeTruthy();

    act(() => {
      socket.emitFromServer(SOCKET_EVENTS.roomState, {
        ...room(),
        version: 3,
      });
    });

    await waitFor(() => expect(screen.queryByText("GuestPlayer")).toBeNull());
    expect(screen.getByText("ArenaPlayer")).toBeTruthy();
    expect(screen.getByText("01 / 02")).toBeTruthy();

    act(() => {
      socket.emitFromServer(SOCKET_EVENTS.roomState, roomWithGuest(2));
    });
    expect(screen.queryByText("GuestPlayer")).toBeNull();
    expect(screen.getByText("ArenaPlayer")).toBeTruthy();
  });

  it("leaves from the actual lobby route and renders the exit navigation", async () => {
    const socket = openAt("/room/ABC234", room());

    expect(
      await screen.findByRole("heading", { name: "Room ABC234" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));

    expect(
      await screen.findByRole("heading", { name: "You have left the room" }),
    ).toBeTruthy();
    await expectPath("/room-exit");
    expect(screen.getByRole("link", { name: "Back to Arena" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Leaderboard" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "My Profile" })).toBeTruthy();

    act(() => {
      socket.emitFromServer(SOCKET_EVENTS.roomLeft, {
        roomId: "room-ABC234",
        code: "ABC234",
      });
      socket.emitFromServer(SOCKET_EVENTS.roomState, room("ABC234"));
    });
    expect(
      screen.getAllByRole("heading", { name: "You have left the room" }),
    ).toHaveLength(1);
  });

  it.each([
    ["Back to Arena", "/"],
    ["Leaderboard", "/leaderboard"],
    ["My Profile", "/profile"],
  ])("navigates the %s link to %s", async (label, destination) => {
    openAt("/room-exit", null);
    expect(
      await screen.findByRole("heading", { name: "You have left the room" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: label }));
    await expectPath(destination);
  });

  it("routes a kicked player to the same visible exit page", async () => {
    const socket = openAt("/room/ABC234", room());
    expect(
      await screen.findByRole("heading", { name: "Room ABC234" }),
    ).toBeTruthy();

    act(() => {
      socket.emitFromServer(SOCKET_EVENTS.roomKicked, {
        roomId: "room-ABC234",
        code: "ABC234",
        message: "You were removed from the room by the host",
      });
    });

    expect(
      await screen.findByRole("heading", { name: "You have left the room" }),
    ).toBeTruthy();
    await expectPath("/room-exit");
    expect(
      screen.getByText("You were removed from the room by the host"),
    ).toBeTruthy();
  });

  it("names the selected player and allows Cancel or native Escape without kicking", async () => {
    const { action, trigger, dialog } = await openRemoveDialog();
    expect(
      screen.getByRole("dialog", {
        name: "Remove player?",
        description: /GuestPlayer/,
      }),
    ).toBe(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(dialog.open).toBe(false);

    fireEvent.click(trigger);
    expect(dialog.open).toBe(true);
    // Escape fires a cancel event. The browser closes the dialog unless prevented.
    expect(fireEvent(dialog, new Event("cancel", { cancelable: true }))).toBe(
      true,
    );
    expect(action).not.toHaveBeenCalled();
  });

  it("sends one kick and waits for the acknowledged roster before removing the player", async () => {
    const { action, trigger, dialog, guest } = await openRemoveDialog();
    let acknowledge!: (result: unknown) => void;
    action.mockReturnValueOnce(
      new Promise((resolve) => {
        acknowledge = resolve;
      }),
    );
    const remove = within(dialog).getByRole("button", { name: "Remove" });
    fireEvent.click(remove);
    fireEvent.click(remove);
    fireEvent.click(trigger);
    expect(action).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledWith(SOCKET_EVENTS.roomKick, {
      userId: guest.userId,
    });
    expect(dialog.open).toBe(false);
    expect(trigger.matches(":disabled")).toBe(true);
    expect(screen.getByText("Removing...")).toBeTruthy();

    await act(async () => {
      acknowledge({ ok: true, snapshot: { ...room(), version: 3 } });
    });
    expect(screen.queryByText(guest.username)).toBeNull();
  });

  it("keeps the player and allows retry after a kick error", async () => {
    const { action, trigger, dialog } = await openRemoveDialog();
    action.mockResolvedValueOnce({
      ok: false,
      code: "NOT_HOST",
      message: "Only the host can remove players.",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Only the host can remove players.",
    );
    fireEvent.click(trigger);
    expect(dialog.open).toBe(true);
  });

  it("dismisses the confirmation if the player leaves before confirmation", async () => {
    const { socket, action, dialog } = await openRemoveDialog();
    act(() => {
      socket.emitFromServer(SOCKET_EVENTS.roomState, { ...room(), version: 3 });
    });
    expect(dialog.isConnected).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it("limits the host selector by room capacity and sends no quiz duration", async () => {
    const socket = openAt("/room/ABC234", { ...roomWithGuest(2), size: 4 });
    const button = await screen.findByRole("button", { name: "Change Game" });
    const dialog = document.querySelector("dialog")!;
    dialog.showModal = () => dialog.setAttribute("open", "");
    dialog.close = () => dialog.removeAttribute("open");
    fireEvent.click(button);
    expect(
      screen.getByRole("button", { name: "Math Duel" }).matches(":disabled"),
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "CS Quiz" }));
    expect(
      screen.getByRole("button", { name: "60s" }).matches(":disabled"),
    ).toBe(true);
    const action = vi.spyOn(socket, "emitWithAck").mockResolvedValueOnce({
      ok: true,
      snapshot: {
        ...roomWithGuest(3),
        size: 4,
        mode: "cs-quiz",
        timerSeconds: null,
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(dialog.open).toBe(false));
    expect(action).toHaveBeenCalledWith(SOCKET_EVENTS.roomChangeGame, {
      roomId: room().roomId,
      version: 2,
      mode: "cs-quiz",
      timerSeconds: null,
    });
  });

  it.each([true, false])(
    "returns from results on a host game change and ignores late results (host %s)",
    async (host) => {
      const original = roomWithGuest(1);
      const players = original.players.map((player, i) => ({
        ...player,
        isHost: i === (host ? 0 : 1),
      }));
      const state = {
        ...original,
        players,
        hostId: players[host ? 0 : 1].userId,
        matchId: "old",
      };
      const socket = openAt("/room/ABC234/game", {
        ...state,
        status: "results",
      });
      await expectPath("/room/ABC234/game");
      const end = { xpSaved: false, results: [] };
      act(() => socket.emitFromServer(SOCKET_EVENTS.gameEnd, end, "old"));
      await screen.findByRole("heading", { name: "Results" });
      expect(!!screen.queryByRole("button", { name: "Change Game" })).toBe(
        host,
      );
      expect(
        screen.getByRole("button", {
          name: host ? "Rematch" : "Back to lobby",
        }),
      ).toBeTruthy();
      expect(screen.getByRole("button", { name: "Leave Room" })).toBeTruthy();
      act(() =>
        socket.emitFromServer(SOCKET_EVENTS.roomState, {
          ...state,
          version: 2,
          matchId: undefined,
          mode: "math-duel",
          status: "lobby",
        }),
      );
      await expectPath("/room/ABC234");
      act(() => socket.emitFromServer(SOCKET_EVENTS.gameEnd, end, "old"));
      await expectPath("/room/ABC234");
      expect(screen.queryByRole("heading", { name: "Results" })).toBeNull();
      expect(!!screen.queryByRole("button", { name: "Change Game" })).toBe(
        host,
      );
    },
  );

  it("keeps natural match completion on the actual game results route", async () => {
    const socket = openAt("/room/ABC234/game", room("ABC234", "playing"));
    expect(
      await screen.findByRole("region", { name: "Type Battle arena" }),
    ).toBeTruthy();

    act(() => {
      socket.emitFromServer(
        SOCKET_EVENTS.gameEnd,
        {
          xpSaved: false,
          results: [],
        },
        matchId,
      );
      socket.emitFromServer(SOCKET_EVENTS.roomState, {
        ...room("ABC234", "results"),
        version: 2,
      });
    });

    expect(
      await screen.findByRole("heading", { name: "Results" }),
    ).toBeTruthy();
    expect(window.location.pathname).toBe("/room/ABC234/game");
    expect(
      screen.queryByRole("heading", { name: "You have left the room" }),
    ).toBeNull();
  });

  it("does not let an old room end event exit a different active room", async () => {
    const socket = openAt("/room/DEF456", room("DEF456"));
    expect(
      await screen.findByRole("heading", { name: "Room DEF456" }),
    ).toBeTruthy();

    act(() => {
      socket.emitFromServer(SOCKET_EVENTS.roomLeft, {
        roomId: "room-ABC234",
        code: "ABC234",
      });
    });

    expect(window.location.pathname).toBe("/room/DEF456");
    expect(screen.getByRole("heading", { name: "Room DEF456" })).toBeTruthy();
  });

  it("keeps a direct exit route after remount and does not restore a stale room", async () => {
    openAt("/room-exit", null);
    expect(
      await screen.findByRole("heading", { name: "You have left the room" }),
    ).toBeTruthy();

    cleanup();
    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "You have left the room" }),
    ).toBeTruthy();
    expect(window.location.pathname).toBe("/room-exit");
  });

  it("replaces the room history entry so back navigation cannot restore the exited room", async () => {
    const socket = openAt("/room/ABC234", room());
    expect(
      await screen.findByRole("heading", { name: "Room ABC234" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    expect(
      await screen.findByRole("heading", { name: "You have left the room" }),
    ).toBeTruthy();
    await expectPath("/room-exit");

    fireEvent.click(screen.getByRole("link", { name: "Leaderboard" }));
    await expectPath("/leaderboard");
    window.history.back();
    await expectPath("/room-exit");
    window.history.back();
    await expectPath("/");
    expect(window.location.pathname).not.toBe("/room/ABC234");
    socket.disconnect();
  });
});
