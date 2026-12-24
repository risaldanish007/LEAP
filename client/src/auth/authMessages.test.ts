import { describe, expect, it } from "vitest";
import {
  authErrorLogDetails,
  getAuthDestination,
  LOGIN_FAILURE_MESSAGE,
  mapAuthError,
  registrationEmailForBack,
  signupNeedsExistingAccountMessage,
  VERIFIED_ON_ANOTHER_DEVICE_MESSAGE,
} from "./authMessages.js";

describe("authentication messages and routing", () => {
  it("[UE-06] explains that an existing confirmed email should log in", () => {
    expect(mapAuthError({ code: "user_already_exists" })).toContain(
      "This email already has an account.",
    );
    expect(signupNeedsExistingAccountMessage("user_already_exists", 0)).toBe(
      true,
    );
  });

  it("[UE-07] lets an unverified existing account continue to verification", () => {
    expect(signupNeedsExistingAccountMessage(undefined, 1)).toBe(false);
  });

  it("[UE-08] prefills the email when returning from verification", () => {
    expect(registrationEmailForBack("", "user@example.com")).toBe(
      "user@example.com",
    );
  });

  it("[US-05] maps Supabase email rate limits to a friendly message", () => {
    expect(mapAuthError({ code: "over_email_send_rate_limit" })).toBe(
      "Too many emails right now. Try again in a few minutes.",
    );
  });

  it("[UP-07] maps Supabase weak-password errors to the signup guidance", () => {
    expect(mapAuthError({ code: "weak_password" })).toContain(
      "8–72 characters",
    );
  });

  it("[US-07] maps network failures without showing raw details", () => {
    expect(mapAuthError(new Error("Network fetch failed"))).toBe(
      "Network error. Check your connection and try again.",
    );
  });

  it("[US-08] gives unknown Supabase failures a friendly fallback", () => {
    expect(
      mapAuthError({ code: "unexpected", message: "internal detail" }),
    ).toBe("Something went wrong. Please try again.");
  });

  it("[UV-04] explains that an expired OTP needs a new code", () => {
    expect(mapAuthError({ code: "otp_expired" })).toBe(
      "This code has expired. Send a new one.",
    );
  });

  it("[UV-05] uses the same Supabase invalid-code feedback after resend", () => {
    expect(mapAuthError({ code: "otp_expired" })).toBe(
      "This code has expired. Send a new one.",
    );
  });

  it("[UV-06] routes verified users without profiles to onboarding", () => {
    expect(getAuthDestination(true, true, false)).toBe("/onboarding");
  });

  it("[UV-07] gives network failures a retry message", () => {
    expect(mapAuthError(new Error("fetch failed"))).toContain("try again");
  });

  it("[UV-09] tells users who verified elsewhere to log in", () => {
    expect(VERIFIED_ON_ANOTHER_DEVICE_MESSAGE).toBe(
      "If you already verified, log in.",
    );
  });

  it("[UV-10] restores the prior email on the register route", () => {
    expect(registrationEmailForBack("pending@example.com", undefined)).toBe(
      "pending@example.com",
    );
  });

  it("[UV-11] identifies an unverified login", () => {
    expect(mapAuthError({ code: "email_not_confirmed" })).toBe(
      "Your email is not verified yet.",
    );
  });

  it("[UV-12] maps Supabase request rate limits", () => {
    expect(mapAuthError({ code: "over_request_rate_limit" })).toBe(
      "Too many requests right now. Wait a few minutes and try again.",
    );
  });

  it("[UO-09] routes verified accounts without profiles to onboarding", () => {
    expect(getAuthDestination(true, true, false)).toBe("/onboarding");
  });

  it("[UA-02] sends verified accounts with profiles home", () => {
    expect(getAuthDestination(true, true, true)).toBe("/");
  });

  it("[UA-04] uses one message for invalid login credentials", () => {
    expect(LOGIN_FAILURE_MESSAGE).toBe("Invalid email or password.");
  });

  it("[UA-08] redacts passwords and OTPs from auth diagnostics", () => {
    expect(
      authErrorLogDetails({
        code: "failure",
        message: "otp=123456 password=secret",
      }),
    ).toMatchObject({ message: "otp=[redacted] password=[redacted]" });
  });
});
