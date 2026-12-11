"use server";

import { randomBytes } from "crypto";
import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import type { Unauthenticated } from "@/lib/types/library";

// The signed-in user's private calendar link (/cal/<token>). The CalendarFeed row exists only while the
// feed is on; every query is scoped by the session's user id, and nothing here takes an id from the client.

type FeedState = { token: string | null };

const mint = () => randomBytes(32).toString("base64url");
const stored = async (userId: string): Promise<FeedState> => ({
  token: (await db.calendarFeed.findUnique({ where: { userId }, select: { token: true } }))?.token ?? null,
});

/** The current link's token, or null when the feed is off or the visitor is signed out. */
export async function getCalendarFeed(): Promise<FeedState> {
  const userId = await currentUserId();
  return userId ? stored(userId) : { token: null };
}

/** On mints a token only when there is none (a double submit keeps the first); off deletes it for good. */
export async function setCalendarFeed(input: { enabled: boolean }): Promise<FeedState | Unauthenticated> {
  const { enabled } = z.object({ enabled: z.boolean() }).parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  if (!enabled) {
    await db.calendarFeed.deleteMany({ where: { userId } });
    return { token: null };
  }
  await db.calendarFeed.createMany({ data: [{ userId, token: mint() }], skipDuplicates: true });
  return stored(userId);
}

/** A new token for a feed that is on; the old link is dead at once. A feed that is off stays off. */
export async function resetCalendarFeed(): Promise<FeedState | Unauthenticated> {
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  await db.calendarFeed.updateMany({ where: { userId }, data: { token: mint() } });
  return stored(userId);
}
