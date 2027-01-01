// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MotionPreference } from "../components/MotionPreference.js";
import { SettingsPage } from "./SettingsPage.js";

const auth = vi.hoisted(() => ({
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock("../auth/AuthContext.js", () => ({
  useAuth: () => ({
    session: { user: { id: "owner", email: "owner@example.test" } },
  }),
}));
vi.mock("../lib/supabase.js", () => ({
  supabase: { auth },
  createRecoveryAuth: () => ({
    ...auth,
    signOut: async () => ({ error: null }),
    dispose: async () => undefined,
  }),
}));

function open() {
  return render(
    <MemoryRouter>
      <MotionPreference>
        <SettingsPage />
      </MotionPreference>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("locks recovery to the signed-in email and requires the same verified user ID", async () => {
  open();
  const email = "owner@example.test";
  expect(screen.getByText(email)).toBeTruthy();
  fireEvent.click(screen.getByText("Change Password"));
  const input = screen.getByLabelText("Email address") as HTMLInputElement;
  expect(input.readOnly).toBe(true);
  expect(input.value).toBe(email);
  auth.resetPasswordForEmail.mockResolvedValue({ error: null });
  fireEvent.click(screen.getByText("SEND CODE"));
  const code = await screen.findByLabelText("Verification code");
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith(email);
  expect(screen.queryByText("Wrong email?")).toBeNull();
  auth.verifyOtp
    .mockResolvedValueOnce({
      data: { session: { user: { id: "another", email } } },
    })
    .mockResolvedValueOnce({
      data: { session: { user: { id: "owner", email } } },
    });
  fireEvent.change(code, { target: { value: "111111" } });
  await screen.findByText(/Invalid or expired/);
  expect(screen.queryByLabelText("New password")).toBeNull();
  await waitFor(() => expect(code.hasAttribute("disabled")).toBe(false));
  fireEvent.change(code, { target: { value: "222222" } });
  const password = await screen.findByLabelText("New password");
  expect(auth.verifyOtp).toHaveBeenLastCalledWith({
    email,
    token: "222222",
    type: "recovery",
  });
  auth.updateUser.mockResolvedValue({ error: null });
  auth.signOut.mockResolvedValue({ error: null });
  for (const field of [password, screen.getByLabelText("Confirm password")])
    fireEvent.change(field, { target: { value: "PaperCloud92" } });
  fireEvent.click(screen.getByText("UPDATE PASSWORD"));
  await waitFor(() =>
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" }),
  );
  expect(auth.updateUser).toHaveBeenCalledTimes(1);
});

it("confirms global logout and allows cancellation and retry", async () => {
  open();
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => dialog.setAttribute("open", "");
  dialog.close = () => dialog.removeAttribute("open");
  fireEvent.click(screen.getByText("Log Out From All Devices"));
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.click(screen.getByText("Cancel"));
  expect(auth.signOut).not.toHaveBeenCalled();
  auth.signOut
    .mockResolvedValueOnce({ error: new Error() })
    .mockResolvedValueOnce({ error: null });
  fireEvent.click(screen.getByText("Log Out From All Devices"));
  fireEvent.click(screen.getByText("Log out"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("Log out"));
  await waitFor(() => expect(dialog.open).toBe(false));
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "global" });
});

it("remembers reduced motion and respects the device override", () => {
  const first = open();
  fireEvent.click(screen.getByRole("switch"));
  expect(document.documentElement.hasAttribute("data-reduce-motion")).toBe(
    true,
  );
  first.unmount();
  const second = open();
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("switch"));
  expect(document.documentElement.hasAttribute("data-reduce-motion")).toBe(
    false,
  );
  second.unmount();
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  open();
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(true);
});
