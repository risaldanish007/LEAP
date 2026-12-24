import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "./api.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("shows the username conflict message for a duplicate username", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              code: "USERNAME_TAKEN",
              error: "This username is already taken. Please choose another.",
            }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    await expect(
      apiRequest("/profile", "token", { method: "POST" }),
    ).rejects.toThrow("This username is already taken. Please choose another.");
  });

  it("returns the successful onboarding profile", async () => {
    const profile = { id: "user-id", username: "NewPlayer" };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(profile), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    await expect(
      apiRequest("/profile", "token", { method: "POST" }),
    ).resolves.toEqual(profile);
  });

  it("keeps network failures separate from server errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("offline"))),
    );

    await expect(apiRequest("/profile", "token")).rejects.toThrow(
      "Network error. Check your connection and try again.",
    );
  });

  it("shows a generic message for unexpected server errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not-json", { status: 500 })),
    );

    await expect(apiRequest("/profile", "token")).rejects.toThrow(
      "Server error. Please try again.",
    );
  });
});
