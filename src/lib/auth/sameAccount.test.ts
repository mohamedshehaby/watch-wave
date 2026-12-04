import { beforeEach, describe, expect, it, vi } from "vitest";

// Sign-in and password reset must resolve an email to the same account, whatever the casing.
const m = vi.hoisted(() => {
  const table = [
    { id: "upper", name: "B", email: "Bob@x.com", image: null, hashedPassword: "$2b$10$upper", createdAt: 1 },
    { id: "lower", name: "b", email: "bob@x.com", image: null, hashedPassword: "$2b$10$lower", createdAt: 2 },
  ];
  return {
    queryRaw: vi.fn(async (_s: TemplateStringsArray, email: string) =>
      table
        .filter((r) => r.email.toLowerCase() === email.toLowerCase())
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(0, 1)
        .map(({ createdAt: _c, ...r }) => r),
    ),
    compare: vi.fn(),
    issueToken: vi.fn(),
  };
});
vi.mock("@/lib/db", () => ({ default: { $queryRaw: m.queryRaw } }));
vi.mock("bcrypt", () => ({ compare: m.compare }));
vi.mock("@next-auth/prisma-adapter", () => ({ PrismaAdapter: () => ({}) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/authTokens", () => ({ issueToken: m.issueToken, consumeToken: vi.fn(), allowAuthEmail: async () => true, allowSignIn: async () => true, clearSignInFailures: async () => {} }));

import { authorizeCredentials, INVALID_CREDENTIALS } from "./authOptions";
import { processPasswordResetRequest } from "@/lib/authEmails";

beforeEach(() => {
  m.compare.mockReset();
  m.issueToken.mockReset().mockResolvedValue("tok");
});

describe("sign-in and reset resolve the same account", () => {
  it.each(["bob@x.com", "Bob@x.com", "BOB@X.COM"])("for %s", async (typed) => {
    m.compare.mockImplementation(async (_pw: string, hash: string) => hash === "$2b$10$upper");
    expect((await authorizeCredentials({ email: typed, password: "pw-test-value" })).id).toBe("upper");
    await processPasswordResetRequest(typed.toLowerCase(), null);
    expect(m.issueToken).toHaveBeenCalledWith("upper", "RESET_PASSWORD");
  });

  it("a legacy Bob@ user signs in typing bob@", async () => {
    m.compare.mockResolvedValue(true);
    expect((await authorizeCredentials({ email: "bob@x.com", password: "pw-test-value" })).email).toBe("Bob@x.com");
  });

  it("a missing user still costs one dummy compare and gets the generic message", async () => {
    m.compare.mockResolvedValue(false);
    await expect(authorizeCredentials({ email: "nobody@x.com", password: "pw-test-value" })).rejects.toThrow(INVALID_CREDENTIALS);
    expect(m.compare).toHaveBeenCalledTimes(1);
    expect(m.compare.mock.calls[0][1]).toMatch(/^\$2[aby]\$10\$/);
    expect(m.queryRaw).toHaveBeenCalled();
  });
});
