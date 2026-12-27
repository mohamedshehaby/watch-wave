import { currentAccount } from "@/lib/auth/currentUserId";

export const dynamic = "force-dynamic";

const UNCACHED = { "Cache-Control": "no-store" };

/**
 * Tuner's boot gate (the bundle in public/tuner calls it before rendering anything): who is signed in,
 * and whether the stream relay is there for them. Anything but this 200 sends the bundle to /auth. The
 * relay serves only an account whose email is verified (`GET /api/tuner/proxy` answers 403 `unverified`
 * to any other), so an unverified account is told it is off and the bundle never tries it.
 */
export async function GET(): Promise<Response> {
  const account = await currentAccount();
  if (!account) return Response.json({ error: "unauthenticated" }, { status: 401, headers: UNCACHED });
  const relay = process.env.TUNER_PROXY === "1" && account.emailVerified;
  return Response.json({ userId: account.id, relay }, { headers: UNCACHED });
}
