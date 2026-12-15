"use server";

import { randomBytes } from "crypto";
import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import type { Unauthenticated } from "@/lib/types/library";

// The signed-in user's public profile link (/u/<token>). The PublicProfile row exists only while it is on;
// every query is scoped by the session's user id, and nothing here takes an id from the client. There is no
// reset: off then on mints a new link, and old copies stay dead.

type ProfileState = { token: string | null };

const mint = () => randomBytes(32).toString("base64url");
const stored = async (userId: string): Promise<ProfileState> => ({
  token: (await db.publicProfile.findUnique({ where: { userId }, select: { token: true } }))?.token ?? null,
});

/** The current link's token, or null when the profile is off or the visitor is signed out. */
export async function getPublicProfileState(): Promise<ProfileState> {
  const userId = await currentUserId();
  return userId ? stored(userId) : { token: null };
}

/** On mints a token only when there is none (a double submit keeps the first); off deletes it for good. */
export async function setPublicProfile(input: { enabled: boolean }): Promise<ProfileState | Unauthenticated> {
  const { enabled } = z.object({ enabled: z.boolean() }).parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  if (!enabled) {
    await db.publicProfile.deleteMany({ where: { userId } });
    return { token: null };
  }
  await db.publicProfile.createMany({ data: [{ userId, token: mint() }], skipDuplicates: true });
  return stored(userId);
}
