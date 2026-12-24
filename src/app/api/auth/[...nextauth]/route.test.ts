import { describe, expect, it, vi } from "vitest";
import { hasSignedOutHint, signedOutHint } from "@/lib/authHint";

const handler = vi.hoisted(() => vi.fn());
vi.mock("next-auth", () => ({ default: () => handler }));
vi.mock("@/lib/auth/authOptions", () => ({ authOptions: {} }));

import { GET, POST } from "./route";

const context = { params: Promise.resolve({ nextauth: ["callback", "credentials"] }) };

describe("/api/auth/*", () => {
  it.each([["GET", GET], ["POST", POST]] as const)(
    "%s: next-auth's answer, its cookies kept, plus the cookie that deletes the signed-out hint",
    async (_name, route) => {
      const headers = new Headers({ "Content-Type": "application/json" });
      headers.append("Set-Cookie", "next-auth.session-token=abc; Path=/; HttpOnly");
      handler.mockResolvedValue(new Response('{"url":"/"}', { status: 200, headers }));
      const request = new Request("http://localhost/api/auth/callback/credentials");

      const response = await route(request as never, context);

      expect(handler).toHaveBeenCalledWith(request, context);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('{"url":"/"}');
      const cookies = response.headers.getSetCookie();
      expect(cookies).toHaveLength(2);
      expect(cookies[0]).toContain("next-auth.session-token=abc");

      // A browser that held the hint drops it on this answer.
      document.cookie = signedOutHint();
      document.cookie = cookies[1]!;
      expect(hasSignedOutHint(document.cookie)).toBe(false);
    },
  );
});
