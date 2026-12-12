import { currentUserId } from "@/lib/auth/currentUserId";

export const dynamic = "force-dynamic";

const UNCACHED = { "Cache-Control": "no-store" };

/**
 * Tuner's boot gate (the bundle in public/tuner calls it before rendering anything): who is signed in,
 * and whether the stream relay is on. Anything but this 200 sends the bundle to /auth.
 */
export async function GET(): Promise<Response> {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthenticated" }, { status: 401, headers: UNCACHED });
  return Response.json({ userId, relay: process.env.TUNER_PROXY === "1" }, { headers: UNCACHED });
}
