import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");
const register = read("../../../client/src/pages/RegisterPage.tsx");
const login = read("../../../client/src/pages/LoginPage.tsx");
const verify = read("../../../client/src/pages/VerifyPage.tsx");
const migration = read("../../../supabase/migrations/004_auth_accounts.sql");
const profileSchema = read("../../../supabase/migrations/001_profiles.sql");
const context = read("../../../client/src/auth/AuthContext.tsx");

describe("auth client integration contracts", () => {
  it("[UP-05] provides show-hide and password manager autocomplete", () => {
    expect(register).toContain('type={showPassword ? "text" : "password"}');
    expect(register).toContain('autoComplete="new-password"');
    expect(login).toContain('type={showPassword ? "text" : "password"}');
    expect(login).toContain('autoComplete="current-password"');
    expect(register).toContain("password !== password.trim()");
  });
  it("[US-01] sends a signup request with normalized email and retains the form on failure", () => {
    expect(register).toMatch(
      /supabase\.auth\.signUp\(\{\s*email: normalizeEmail\(email\),\s*password,?\s*\}\)/,
    );
    expect(register).toContain(
      'navigate("/verify", { state: { email: pendingEmail } })',
    );
    expect(register).toContain("setEmail(event.target.value)");
  });
  it("[US-02] guards duplicate submits and disables pending buttons", () => {
    expect(register).toContain("if (busyRef.current) return");
    expect(register).toContain("disabled={busy}");
  });
  it("[US-03] resends with Supabase signup type and email", () => {
    expect(verify).toContain('supabase.auth.resend({ type: "signup", email })');
    expect(verify).toContain(
      'setMessage("A new verification code has been sent.")',
    );
    expect(verify).not.toContain("/auth/resend-otp");
  });
  it("[UV-01] sets numeric one-time-code input and normalizes pasted separators", () => {
    expect(verify).toContain('autoComplete="one-time-code"');
    expect(verify).toContain('inputMode="numeric"');
    expect(verify).toContain("normalizeOtpCode(event.target.value)");
    expect(verify).toContain("digits.length === OTP_LENGTH");
  });
  it("[UV-09] shows a login link for an email verified on another device", () => {
    expect(verify).toContain("VERIFIED_ON_ANOTHER_DEVICE_MESSAGE");
    expect(verify).toContain('to="/login"');
  });
  it("[UV-11] resends signup OTP after an unverified password login", () => {
    expect(login).toContain('error.code === "email_not_confirmed"');
    expect(login).toContain("supabase.auth.resend({");
    expect(login).toContain('type: "signup"');
    expect(login).toContain(
      'navigate("/verify", { replace: true, state: { email: normalized } })',
    );
  });
  it("[UV-02] asks Supabase Auth to verify the signup OTP", () => {
    expect(verify).toContain("supabase.auth.verifyOtp({");
    expect(verify).toContain('type: "signup"');
    expect(verify).not.toContain("/auth/verify-otp");
  });
  it("[UV-03] shows Supabase's rejection for an incorrect OTP", () => {
    expect(verify).toContain("if (error)");
    expect(verify).toContain("setMessage(mapAuthError(error))");
  });
  it("[UV-06] clears pending email after successful verification", () => {
    expect(verify).toContain('removeItem("leap.registration.email")');
    expect(verify).toContain('navigate("/onboarding", { replace: true })');
  });
  it("[UV-08] retains only the pending email for a refresh", () => {
    expect(register).toContain(
      'setItem("leap.registration.email", pendingEmail)',
    );
    expect(verify).toContain('getItem("leap.registration.email")');
    expect(verify).not.toMatch(/cooldown|attempt|lockout/i);
    expect(register).not.toMatch(/sessionStorage[^\n]*password/i);
  });
  it("[UP-06] never places the password in persisted registration state", () => {
    expect(register).not.toMatch(/sessionStorage[^\n]*password/i);
    const logLines = (register + login + verify)
      .split("\n")
      .filter((line) => line.includes("console.warn"));
    expect(logLines.every((line) => !/password|otp|token/i.test(line))).toBe(
      true,
    );
  });
  it("[UA-06] applies verified-email and email normalization checks at the server and database", () => {
    expect(migration).toContain("email_confirmed_at is not null");
    expect(migration).toContain("profiles_username_lower_uidx");
    expect(migration).toContain("leap_normalize_email(p_email_normalized)");
    expect(profileSchema).toContain("domain in (");
  });
  it("[UO-02] creates profile and private email inside the same database function", () => {
    expect(migration).toContain("security definer");
    expect(migration).toContain("insert into public.profiles");
    expect(migration).toContain("insert into public.account_emails");
    expect(migration).toMatch(
      /exception when unique_violation[\s\S]*raise exception using message = 'EMAIL_ALREADY_REGISTERED'/,
    );
  });
  it("[UO-03] uses a lowercased database username index as the final arbiter", () => {
    expect(migration).toContain(
      "create unique index profiles_username_lower_uidx on public.profiles (lower(username))",
    );
    expect(migration).toContain(
      "raise exception using message = 'USERNAME_TAKEN'",
    );
  });
  it("[UA-03] clears registration storage on sign-out", () => {
    expect(context).toContain('removeItem("leap.registration.email")');
  });
  it("[UA-08] logs auth error metadata without credentials or OTPs", () => {
    const logCalls = [
      ...(register + login + verify).matchAll(/console\.warn\([\s\S]*?\);/g),
    ].map(([call]) => call);
    expect(logCalls).toHaveLength(5);
    expect(
      logCalls.every(
        (call) =>
          call.includes("authErrorLogDetails(") &&
          !/password|token|value/i.test(call),
      ),
    ).toBe(true);
  });
});
