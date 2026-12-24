import { describe, expect, it } from "vitest";
import { newPasswordError, passwordSchema } from "@/lib/authSchemas";

const code = (value: unknown) => {
  const parsed = passwordSchema.safeParse(value);
  return parsed.success ? null : newPasswordError(parsed.error);
};

describe("passwordSchema (new passwords only)", () => {
  it("accepts 8 characters up to 72 bytes", () => {
    expect(code("12345678")).toBeNull();
    expect(code("a".repeat(72))).toBeNull();
    expect(code("م".repeat(36))).toBeNull();
  });

  it("refuses what bcrypt would cut: more than 72 UTF-8 bytes, whatever the character count", () => {
    expect(code("a".repeat(73))).toBe("passwordTooLong");
    // 37 Arabic letters are 74 bytes; 19 emoji are 76.
    expect(code("م".repeat(37))).toBe("passwordTooLong");
    expect(code("🎬".repeat(19))).toBe("passwordTooLong");
  });

  it("still says too short for a short one, and for anything that is not a string", () => {
    expect(code("short")).toBe("passwordTooShort");
    expect(code(null)).toBe("passwordTooShort");
    expect(code(undefined)).toBe("passwordTooShort");
  });
});
