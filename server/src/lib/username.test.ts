import { describe, expect, it } from "vitest";
import { usernameSchema } from "@leap/shared";

describe("username validation", () => {
  it.each(["abc", "Leap_User7", "1234567890123456"])(
    "accepts %s",
    (username) => {
      expect(usernameSchema.safeParse(username).success).toBe(true);
    },
  );

  it.each(["ab", "12345678901234567", "has space", "bad-name", "shithead"])(
    "rejects %s",
    (username) => {
      expect(usernameSchema.safeParse(username).success).toBe(false);
    },
  );
});
