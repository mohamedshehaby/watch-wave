import { describe, expect, it, vi } from "vitest";

vi.mock("@prisma/client", () => ({ PrismaClient: class {} }));

import { withConnectTimeout } from "./index";

describe("withConnectTimeout", () => {
  it("adds a 15 s connect timeout and keeps the other parameters", () => {
    const url = new URL(withConnectTimeout("postgresql://u:p@host/db?sslmode=require")!);
    expect(url.searchParams.get("connect_timeout")).toBe("15");
    expect(url.searchParams.get("sslmode")).toBe("require");
  });

  it("keeps a timeout that is already set", () => {
    expect(withConnectTimeout("postgresql://u:p@host/db?connect_timeout=30")).toContain("connect_timeout=30");
  });

  it("passes a missing url through", () => {
    expect(withConnectTimeout(undefined)).toBeUndefined();
  });
});
