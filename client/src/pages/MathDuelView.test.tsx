// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import type { GameProblem, RoomState } from "@leap/shared";
import { MathDuelView } from "./MathDuelView.js";
import { CreateRoomPage } from "./CreateRoomPage.js";
import { MemoryRouter } from "react-router-dom";

const context = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  emit: vi.fn(),
}));
vi.mock("../socket/SocketProvider.js", () => ({
  useSocket: () => context.current,
}));
vi.mock("../auth/AuthContext.js", () => ({
  useAuth: () => ({ session: { user: { id: "me" } } }),
}));
vi.mock("../components/GlobalLoader.js", () => ({
  useGlobalLoading: () => () => () => {},
}));
const room: RoomState = {
  roomId: "room",
  code: "ABC234",
  version: 1,
  hostId: "me",
  mode: "math-duel",
  size: 2,
  timerSeconds: 60,
  status: "playing",
  players: [
    {
      userId: "me",
      username: "Player One",
      level: 1,
      domain: "mern",
      isHost: true,
      connected: true,
    },
    {
      userId: "other",
      username: "Player Two",
      level: 1,
      domain: "mern",
      isHost: false,
      connected: true,
    },
  ],
};
const problem: GameProblem = {
  matchId: "match",
  problemId: "problem",
  attemptToken: "attempt",
  problemNumber: 1,
  text: "2 + 3",
  streak: 0,
  multiplier: 1,
  lockedUntil: 0,
  availableAt: 10000,
  endsAt: 70000,
  serverNow: 10000,
};

describe("Math Duel arena", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(10000);
    context.emit.mockReset();
    context.current = {
      room,
      socket: { emit: context.emit },
      connected: true,
      gameProblem: problem,
      gameScores: {
        players: [
          { userId: "me", points: 10 },
          { userId: "other", points: 25 },
        ],
      },
      gameEnd: null,
    };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows actual opposing scores and focuses the numeric input without progress bars", () => {
    render(<MathDuelView />);
    expect(screen.getByText("10")).toBeTruthy();
    expect(screen.getByText("25")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    const input = screen.getByRole("textbox", { name: "Your answer" });
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "5" } });
    fireEvent.submit(input.closest("form")!);
    expect(context.emit).toHaveBeenCalledWith("game:answer", {
      matchId: "match",
      problemId: "problem",
      attemptToken: "attempt",
      text: "5",
    });
    expect(document.activeElement).toBe(input);
  });

  it("keeps focus through wrong/correct results, freeze expiry and reconnection", () => {
    const rendered = render(<MathDuelView />);
    const input = screen.getByRole("textbox") as HTMLInputElement;
    context.current.gameProblem = {
      ...problem,
      attemptToken: "retry",
      lockedUntil: 11000,
    };
    rendered.rerender(<MathDuelView />);
    expect(input.readOnly).toBe(true);
    expect(screen.getByText(/Try again in/)).toBeTruthy();
    expect(document.activeElement).toBe(input);
    act(() => vi.advanceTimersByTime(1000));
    expect(input.readOnly).toBe(false);
    context.current.gameProblem = {
      ...problem,
      problemId: "next",
      attemptToken: "next-attempt",
      text: "4 + 5",
      streak: 1,
      serverNow: 11000,
    };
    rendered.rerender(<MathDuelView />);
    expect(document.activeElement).toBe(input);
    context.current.connected = false;
    rendered.rerender(<MathDuelView />);
    input.blur();
    context.current.connected = true;
    rendered.rerender(<MathDuelView />);
    expect(document.activeElement).toBe(input);
    expect(screen.queryByLabelText("Math Duel countdown")).toBeNull();
  });

  it("does not steal focus from an intentional action", () => {
    const rendered = render(<MathDuelView />);
    const leave = screen.getByRole("button", { name: "Leave match" });
    leave.focus();
    context.current.gameProblem = {
      ...problem,
      problemId: "next",
      text: "4 + 5",
    };
    rendered.rerender(<MathDuelView />);
    act(() => vi.advanceTimersByTime(500));
    expect(document.activeElement).toBe(leave);
  });

  it("shows only server-clock 3-2-1 then removes arena blur without START", () => {
    context.current.room = { ...room, status: "countdown" };
    context.current.gameProblem = null;
    context.current.countdown = {
      startsAt: 13000,
      serverNow: 10000,
      durationSeconds: 60,
    };
    const rendered = render(<MathDuelView />);
    expect(screen.getByLabelText("Math Duel countdown").textContent).toBe("3");
    expect(
      rendered.container.querySelector(".is-counting-down"),
    ).not.toBeNull();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByLabelText("Math Duel countdown").textContent).toBe("2");
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByLabelText("Math Duel countdown").textContent).toBe("1");
    act(() => vi.advanceTimersByTime(1000));
    context.current.room = room;
    context.current.gameProblem = { ...problem, serverNow: 13000 };
    rendered.rerender(<MathDuelView />);
    expect(screen.queryByLabelText("Math Duel countdown")).toBeNull();
    expect(rendered.container.querySelector(".is-counting-down")).toBeNull();
    expect(screen.queryByText("START")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("renders Math Duel stats and XP through the shared results screen", () => {
    context.current.room = { ...room, status: "results" };
    context.current.gameEnd = {
      xpSaved: true,
      results: [
        {
          userId: "me",
          username: "Player One",
          score: 75,
          wpm: null,
          placement: 1,
          forfeited: false,
          mathStats: {
            problemsSolved: 6,
            incorrectAnswers: 2,
            accuracy: 75,
            bestStreak: 4,
          },
          xpAwarded: 72,
          totalXp: 72,
          levelBefore: 1,
          levelAfter: 2,
          newBadges: ["badge_math_wins_01"],
        },
      ],
    };
    render(<MathDuelView />);
    expect(screen.getByText("75 points")).toBeTruthy();
    expect(
      screen.getByText(/6 solved.*2 incorrect.*75% accuracy.*Best streak 4/),
    ).toBeTruthy();
    expect(screen.getByText(/\+72 XP/)).toBeTruthy();
    expect(screen.getByText("Number Rookie")).toBeTruthy();
    expect(screen.queryByText(/WPM/)).toBeNull();
  });

  it("preselects Math Duel and disables all player-count options", () => {
    context.current.room = null;
    render(
      <MemoryRouter initialEntries={["/rooms/create?mode=math-duel"]}>
        <CreateRoomPage />
      </MemoryRouter>,
    );
    expect(
      screen
        .getByRole("button", { name: "Math Duel" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    for (const count of ["2", "4", "6"])
      expect(
        (screen.getByRole("button", { name: count }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    expect(
      screen.getByRole("button", { name: "2" }).getAttribute("aria-pressed"),
    ).toBe("true");
    for (const duration of ["30s", "60s", "120s"])
      expect(
        (screen.getByRole("button", { name: duration }) as HTMLButtonElement)
          .disabled,
      ).toBe(false);
  });
});
