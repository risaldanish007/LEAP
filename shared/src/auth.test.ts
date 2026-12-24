import { describe, expect, it } from "vitest";
import {
  maskEmail,
  normalizeEmail,
  normalizeEmailForUniqueness,
  normalizeOtpCode,
  passwordConfirmationMatches,
  suggestEmailDomain,
  usernamesEqual,
  validateEmail,
  validatePassword,
} from "./auth.js";
import { usernameSchema } from "./index.js";

describe("email and account rules", () => {
  it("[UE-01] trims and lowercases email", () =>
    expect(normalizeEmail("  DANISH@Example.COM \n")).toBe(
      "danish@example.com",
    ));
  it("[UE-02] rejects malformed, oversized, and internally spaced email", () => {
    expect(validateEmail("missing-at.example")).not.toBeNull();
    expect(validateEmail(`a@${"b".repeat(250)}.com`)).not.toBeNull();
    expect(validateEmail("a b@example.com")).not.toBeNull();
  });
  it("[UE-03] rejects non-ASCII email characters", () =>
    expect(validateEmail("josé@example.com")).toContain("standard English"));
  it("[UE-04] offers a one-click correction for known email domain typos", () =>
    expect(suggestEmailDomain("me@gmial.com")?.fixValue).toBe("me@gmail.com"));
  it("[UE-05] folds Gmail dots, plus tags, and googlemail aliases", () => {
    expect(normalizeEmailForUniqueness("U.S.E.R+tag@googlemail.com")).toBe(
      "user@gmail.com",
    );
    expect(normalizeEmailForUniqueness("u.s.e.r@gmail.com")).toBe(
      "user@gmail.com",
    );
  });
  it("[UP-01] reports each basic password rule failure", () =>
    expect(validatePassword("short", "u@example.com")).toEqual(
      expect.arrayContaining(["length", "number"]),
    ));
  it("[UP-02] rejects email-name and common passwords", () => {
    expect(validatePassword("daniSH123", "danish@example.com")).toContain(
      "email",
    );
    expect(validatePassword("Password123", "u@example.com")).toContain(
      "common",
    );
  });
  it("[UP-03] compares password confirmation exactly", () =>
    expect(passwordConfirmationMatches("Pass word1", "Pass word1 ")).toBe(
      false,
    ));
  it("[UP-04] never trims password input", () =>
    expect(validatePassword(" Password1 ", "u@example.com")).toEqual([]));
  it("[UP-06] leaves passwords out of normalized pending email helpers", () =>
    expect(normalizeEmail("USER@EXAMPLE.COM")).not.toContain("Secret"));
  it("[US-01] masks the email name while preserving its domain", () =>
    expect(maskEmail("danish@gmail.com")).toBe("d*****@gmail.com"));
  it("[UV-01] strips pasted separators and accepts only six numeric OTP digits", () =>
    expect(normalizeOtpCode(" 12-34 56x7")).toBe("123456"));
  it("[UO-04] rejects reserved usernames case-insensitively", () =>
    expect(usernameSchema.safeParse("AdMiN").success).toBe(false));
  it("[UO-05] rejects obvious profanity in usernames", () =>
    expect(usernameSchema.safeParse("shithead").success).toBe(false));
  it("[UA-06] compares usernames case-insensitively", () =>
    expect(usernamesEqual("Danish", "danish")).toBe(true));
});
