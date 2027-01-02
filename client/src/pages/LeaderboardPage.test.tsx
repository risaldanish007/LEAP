// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { LeaderboardEntry, LeaderboardResponse } from "@leap/shared";

const { authState, getLeaderboardMock } = vi.hoisted(() => ({
  authState: {
    current: { session: { access_token: "leaderboard-test-token" } },
  },
  getLeaderboardMock: vi.fn(),
}));

vi.mock("../auth/AuthContext.js", () => ({
  useAuth: () => authState.current,
}));

vi.mock("../lib/api.js", () => ({
  getLeaderboard: getLeaderboardMock,
}));

import { LeaderboardPage } from "./LeaderboardPage.js";

function entry(
  rank: number,
  username: string,
  overrides: Partial<LeaderboardEntry> = {},
): LeaderboardEntry {
  return {
    rank,
    username,
    domain: "python-dev",
    level: rank + 4,
    title: "Challenger",
    xp: 1200 - rank * 10,
    ...overrides,
  };
}

function response(
  top: LeaderboardEntry[],
  me: LeaderboardResponse["me"],
): LeaderboardResponse {
  return {
    top,
    me,
    category: "overall",
    timeFilter: "all-time",
    resetsAt: null,
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <LeaderboardPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getLeaderboardMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("LeaderboardPage", () => {
  it("shows a skeleton, then the real ranked data and profile links", async () => {
    let resolveBoard: (value: LeaderboardResponse) => void = () => undefined;
    getLeaderboardMock.mockReturnValue(
      new Promise<LeaderboardResponse>((resolve) => {
        resolveBoard = resolve;
      }),
    );
    renderPage();

    expect(
      screen.getByRole("status", { name: "Loading leaderboard entries" }),
    ).toBeTruthy();
    expect(document.querySelectorAll(".leaderboard-skeleton-row")).toHaveLength(
      8,
    );
    expect(getLeaderboardMock).toHaveBeenCalledWith(
      "leaderboard-test-token",
      "overall",
      "all-time",
    );

    const first = entry(1, "TOP_PLAYER", {
      domain: "mern",
      level: 12,
      xp: 900,
    });
    const second = entry(2, "ME_PLAYER", { level: 9, xp: 700 });
    await act(async () => {
      resolveBoard(
        response([first, second], {
          ...second,
          rank: second.rank,
          inTop: true,
        }),
      );
    });

    expect(
      screen.getByRole("link", { name: "TOP_PLAYER" }).getAttribute("href"),
    ).toBe("/profile/TOP_PLAYER");
    expect(screen.getByRole("link", { name: "ME_PLAYER" })).toBeTruthy();
    expect(screen.getByText("LVL 12")).toBeTruthy();
    expect(screen.getByText("MERN")).toBeTruthy();
    expect(screen.getByText("900")).toBeTruthy();
    expect(
      document.querySelector(".leaderboard-row.is-current"),
    ).not.toBeNull();
    expect(document.body.textContent?.indexOf("TOP_PLAYER")).toBeLessThan(
      document.body.textContent?.indexOf("ME_PLAYER") ?? -1,
    );
  });

  it("shows the existing empty and unranked states", async () => {
    getLeaderboardMock.mockResolvedValueOnce(
      response([], {
        ...entry(1, "NEW_PLAYER", { xp: 0 }),
        rank: null,
        inTop: false,
      }),
    );
    renderPage();

    expect(await screen.findByText("Nobody is ranked yet.")).toBeTruthy();
    expect(screen.getByText("Play a match to get ranked.")).toBeTruthy();
  });

  it("requests category and time selections and renders the selected statistic", async () => {
    const player = entry(1, "FAST_PLAYER", { stat: 72 });
    getLeaderboardMock.mockResolvedValue(response([player], null));
    renderPage();
    await screen.findByRole("link", { name: "FAST_PLAYER" });
    fireEvent.click(screen.getByRole("combobox", { name: "Category" }));
    fireEvent.click(screen.getByRole("option", { name: "Type Battle" }));
    await waitFor(() =>
      expect(getLeaderboardMock).toHaveBeenLastCalledWith(
        "leaderboard-test-token",
        "type-battle",
        "all-time",
      ),
    );
    expect(screen.getByText("72 WPM")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "12H" }));
    await waitFor(() =>
      expect(getLeaderboardMock).toHaveBeenLastCalledWith(
        "leaderboard-test-token",
        "type-battle",
        "12h",
      ),
    );
  });

  it("previews categories without fetching and dismisses on Escape, outside press or blur", async () => {
    getLeaderboardMock.mockResolvedValue(response([], null));
    renderPage();
    await screen.findByText("Nobody is ranked yet.");
    const trigger = screen.getByRole("combobox", { name: "Category" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Overall", "Type Battle", "CS Quiz", "Math Duel"]);
    expect(screen.getByRole("option", { selected: true }).textContent).toBe(
      "Overall",
    );
    fireEvent.keyDown(trigger, { key: "End" });
    expect(trigger.getAttribute("aria-activedescendant")).toBe(
      screen.getByRole("option", { name: "Math Duel" }).id,
    );
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    fireEvent.blur(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(getLeaderboardMock).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(trigger, { key: " " });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    await waitFor(() =>
      expect(getLeaderboardMock).toHaveBeenLastCalledWith(
        "leaderboard-test-token",
        "cs-quiz",
        "all-time",
      ),
    );
    expect(trigger.textContent).toBe("CS Quiz");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("shows the API error and can retry successfully", async () => {
    getLeaderboardMock
      .mockRejectedValueOnce(new Error("Leaderboard unavailable"))
      .mockResolvedValueOnce(
        response([entry(1, "RECOVERED_PLAYER")], {
          ...entry(1, "RECOVERED_PLAYER"),
          rank: 1,
          inTop: true,
        }),
      );
    renderPage();

    expect(await screen.findByRole("alert")).toBeTruthy();
    screen.getByRole("button", { name: "Try again" }).click();
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "RECOVERED_PLAYER" }),
      ).toBeTruthy(),
    );
  });
});
