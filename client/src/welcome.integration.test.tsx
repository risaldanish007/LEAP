// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { App } from "./App.js";

const profile = { id: "new-user", username: "FirstPlayer" };
let current: typeof profile | null;

vi.mock("./auth/AuthContext.js", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    session: { user: { id: profile.id }, access_token: "fixture" },
    emailVerified: true,
    profile: current,
    setProfile: (value: typeof profile) => {
      current = value;
    },
  }),
}));
vi.mock("./lib/supabase.js", () => ({ supabase: { auth: {} } }));
vi.mock("./socket/SocketProvider.js", () => ({
  SocketProvider: ({ children }: { children: ReactNode }) => children,
  useSocket: () => ({ roomStore: { kind: "none" } }),
}));
vi.mock("./pages/HomePage.js", () => ({ HomePage: () => <p>Arena home</p> }));

beforeEach(() => {
  current = null;
  window.history.replaceState({}, "", "/onboarding");
  vi.stubGlobal("scrollTo", vi.fn());
  // jsdom exposes the open attribute but lacks the native modal methods.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.unstubAllGlobals();
});

it.each([201, 200, 409])(
  "shows the welcome only for a new profile (HTTP %i)",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(status === 409 ? { code: "USERNAME_TAKEN" } : profile, {
          status,
        }),
      ),
    );
    const app = render(<App />);
    fireEvent.change(screen.getByLabelText(/Username/), {
      target: { value: profile.username },
    });
    fireEvent.click(screen.getByText("Continue"));
    if (status === 409) {
      await screen.findByText(/already taken/);
    } else {
      await screen.findByText("Arena home");
    }
    if (status === 201) {
      expect(screen.getByRole("dialog").textContent).toContain(
        "Welcome to LEAP.",
      );
      expect(screen.getByText("Math Duel")).toBeTruthy();
      fireEvent.click(screen.getByText("Enter the Arena"));
      app.rerender(<App />);
      expect(screen.queryByRole("dialog")).toBeNull();
      app.unmount();
      render(<App />);
      await screen.findByText("Arena home");
    }
    expect(screen.queryByRole("dialog")).toBeNull();
  },
);

it("opens the same instructions on demand in Settings and returns there", async () => {
  current = profile;
  window.history.replaceState({}, "", "/settings");
  render(<App />);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByText("How to Play"));
  for (const name of ["Type Battle", "CS Quiz", "Math Duel"])
    expect(screen.getByText(name)).toBeTruthy();
  fireEvent.click(screen.getByText("Back to Settings"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(location.pathname).toBe("/settings");
});
