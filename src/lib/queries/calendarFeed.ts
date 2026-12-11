import { isWellFormedToken } from "@/lib/authTokens";
import db from "@/lib/db";

/**
 * Whose calendar feed a /cal/<token> link opens; null for a malformed, unknown or revoked token. Not a "use
 * server" file, so not a callable action. The token is checked before any query (Prisma reads
 * `token: undefined` as "no filter"), and the id never leaves the server: the route only scopes reads by it.
 */
export async function calendarFeedUserId(token: string): Promise<string | null> {
  if (!isWellFormedToken(token)) return null;
  const feed = await db.calendarFeed.findUnique({ where: { token }, select: { userId: true } });
  return feed?.userId ?? null;
}
