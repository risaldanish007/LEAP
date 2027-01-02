// @vitest-environment jsdom
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { App } from "../App.js";
import { supabase } from "../lib/supabase.js";

// Install the fake transport before the real SDK initializes. Load the app once.
const request = vi.hoisted(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://project.example.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "fixture");
  vi.stubGlobal("scrollTo", vi.fn());
  const fetch =
    vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", fetch);
  return fetch;
});
vi.mock("lottie-react", () => ({ LottieLight: () => null }));

const email = "player@example.test";
const oldPassword = "WinterArena91";
const newPassword = "SummerArena92";
const user = { id: "demo", email, email_confirmed_at: "2026-01-01" };
const session = {
  user,
  access_token: "fixture-access",
  refresh_token: "fixture-refresh",
  expires_in: 3600,
  token_type: "bearer",
};
let requests: string[];
let password: string;
let consumed: boolean;
let sendStatus: number;
let logoutStatus: number;

beforeEach(() => {
  requests = [];
  password = oldPassword;
  consumed = false;
  sendStatus = 200;
  logoutStatus = 204;
  // Exercise the real SDK, auth provider and route guards without delivering mail.
  request.mockImplementation(async (url, options = {}) => {
    const path = new URL(url).pathname;
    requests.push(path);
    const body = JSON.parse(String(options.body ?? "{}"));
    const fail = (status: number, code: string) =>
      Response.json({ error_code: code, msg: code }, { status });
    if (path === "/auth/v1/recover" && body.email === email)
      return sendStatus === 200
        ? Response.json({})
        : fail(sendStatus, "user_not_found");
    if (path === "/auth/v1/verify") {
      if (
        body.email !== email ||
        body.type !== "recovery" ||
        body.token !== "345678" ||
        consumed
      )
        return fail(
          403,
          body.token === "111111" ? "invalid_credentials" : "otp_expired",
        );
      consumed = true;
      return Response.json(session);
    }
    if (
      path === "/auth/v1/user" &&
      options.method === "PUT" &&
      consumed &&
      new Headers(options.headers).get("authorization") ===
        "Bearer fixture-access"
    ) {
      password = body.password;
      return Response.json(user);
    }
    if (
      path === "/auth/v1/logout" &&
      new URL(url).searchParams.get("scope") === "local"
    )
      return logoutStatus === 204
        ? new Response(null, { status: 204 })
        : fail(logoutStatus, "logout_failed");
    if (path === "/auth/v1/token")
      return body.password === password && body.email === email
        ? Response.json(session)
        : fail(400, "invalid_credentials");
    if (path === "/api/me") return Response.json(null);
    return fail(400, "unexpected_request");
  });
});

afterEach(async () => {
  cleanup();
  if ((await supabase.auth.getSession()).data.session)
    await supabase.auth.signOut({ scope: "local" });
  request.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

afterAll(async () => {
  await supabase.auth.dispose();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function open(path = "/forgot-password") {
  window.history.replaceState({}, "", path);
  render(<App />);
  await screen.findByLabelText("Email address");
}
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function click(name: string) {
  fireEvent.click(screen.getByText(name, { selector: "button[type=submit]" }));
}
async function send() {
  fill("Email address", email.toUpperCase());
  click("SEND CODE");
  await screen.findByLabelText("Verification code");
}
async function verify() {
  fill("Verification code", "345-678");
  await screen.findByLabelText("New password");
}

it("isolates recovery, enforces password rules, signs out and accepts only the updated password", async () => {
  await open("/login");
  fireEvent.click(screen.getByText("Forgot password?"));
  await send();
  await verify();
  expect(requests).toEqual(["/auth/v1/recover", "/auth/v1/verify"]);
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
  fill("New password", "password1");
  fill("Confirm password", "password1");
  click("UPDATE PASSWORD");
  await screen.findByText(/a letter and a number/, {
    selector: '[role="status"]',
  });
  expect(password).toBe(oldPassword);
  fill("New password", newPassword);
  click("UPDATE PASSWORD");
  await screen.findByText("Passwords do not match.");
  fill("Confirm password", newPassword);
  click("UPDATE PASSWORD");
  await screen.findByText(/Password updated. Sign in/);
  expect(requests.slice(2)).toEqual(["/auth/v1/user", "/auth/v1/logout"]);
  expect(localStorage.length).toBe(0);
  fill("Email address", email);
  fill("Password", oldPassword);
  click("SIGN IN");
  await screen.findByText("Invalid email or password.");
  fill("Password", newPassword);
  click("SIGN IN");
  await waitFor(() => expect(location.pathname).toBe("/onboarding"));
});

it("ignores URL state, rejects bad, expired and reused codes and cleans up on exit", async () => {
  await open("/forgot-password?step=password");
  expect(screen.queryByLabelText("New password")).toBeNull();
  await send();
  for (const code of ["111111", "222222"]) {
    fill("Verification code", code);
    await screen.findByText(/Invalid or expired/);
    await waitFor(() =>
      expect(
        screen.getByLabelText("Verification code").hasAttribute("disabled"),
      ).toBe(false),
    );
  }
  await verify();
  fireEvent.click(screen.getByText("Back to sign in"));
  await waitFor(() => expect(requests).toContain("/auth/v1/logout"));
  fireEvent.click(screen.getByText("Forgot password?"));
  await send();
  fill("Verification code", "345678");
  await screen.findByText(/Invalid or expired/);
  expect(requests).not.toContain("/auth/v1/user");
});

it("keeps account and rate-limit responses neutral and prevents duplicate requests", async () => {
  await open();
  sendStatus = 404;
  await send();
  const notice = screen.getByRole("status").textContent;
  sendStatus = 429;
  const resend = screen.getByText("Resend code");
  fireEvent.click(resend);
  fireEvent.click(resend);
  await waitFor(() => expect(resend.hasAttribute("disabled")).toBe(false));
  expect(screen.getByRole("status").textContent).toBe(notice);
  expect(requests).toEqual(["/auth/v1/recover", "/auth/v1/recover"]);
});

it("never repeats a password update when sign out fails", async () => {
  await open();
  await send();
  await verify();
  logoutStatus = 400;
  fill("New password", newPassword);
  fill("Confirm password", newPassword);
  click("UPDATE PASSWORD");
  await screen.findByText(/could not confirm server sign-out/);
  expect(location.pathname).toBe("/login");
  expect(localStorage.length).toBe(0);
  expect(requests.filter((path) => path === "/auth/v1/user")).toHaveLength(1);
});
