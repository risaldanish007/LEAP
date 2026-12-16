import { describe, expect, it } from "vitest";
import { checkDomainChange } from "./domainChange.js";

const now = new Date("2026-12-16T12:00:00.000Z");

describe("checkDomainChange", () => {
  it("allows the first domain change", () => {
    expect(checkDomainChange(null, now)).toEqual({
      allowed: true,
      nextAllowedAt: null,
    });
  });

  it("rejects a change within 30 days and returns the next allowed date", () => {
    const lastChange = "2026-12-01T12:00:00.000Z";
    expect(checkDomainChange(lastChange, now)).toEqual({
      allowed: false,
      nextAllowedAt: "2026-12-31T12:00:00.000Z",
    });
  });

  it("allows a change once 30 days have elapsed", () => {
    const lastChange = "2026-11-16T12:00:00.000Z";
    expect(checkDomainChange(lastChange, now).allowed).toBe(true);
  });
});
