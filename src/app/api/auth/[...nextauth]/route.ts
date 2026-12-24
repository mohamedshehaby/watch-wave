import type { NextRequest } from "next/server";
import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth/authOptions";
import { clearSignedOutHint } from "@/lib/authHint";

const handler = NextAuth(authOptions);

/**
 * next-auth's handler, plus one header: every answer deletes the browser's "signed out" hint (authHint.ts),
 * so whatever just happened here (a sign-in by any provider or page, a sign-out, a session refresh) the
 * next page view asks the server who is signed in.
 */
async function auth(request: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  const response: Response = await handler(request, context);
  response.headers.append("Set-Cookie", clearSignedOutHint());
  return response;
}

export { auth as GET, auth as POST };
