"use server";

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { MAX_FOLLOWS, type FollowedPerson } from "@/lib/follows";
import { posterPathSchema, titleSchema } from "@/lib/librarySchemas";
import type { Unauthenticated } from "@/lib/types";

const personIdSchema = z.number().int().positive().max(2147483647); // Postgres INTEGER
// The snapshot is coerced, never rejected (like a favorite's title): only its owner ever sees it, and an
// unfollow must always go through.
const followSchema = z.object({
  personId: personIdSchema,
  follow: z.boolean(),
  name: titleSchema,
  profilePath: posterPathSchema,
  knownForDepartment: z.string().trim().min(1).max(50).nullable().catch(null),
});

const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function setFollow(
  input: FollowedPerson & { follow: boolean },
): Promise<{ following: boolean } | Unauthenticated | { error: "limit" }> {
  const { personId, follow, ...snapshot } = followSchema.parse(input);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  if (!follow) {
    await db.personFollow.deleteMany({ where: { userId, personId } });
    return { following: false };
  }

  const where = { userId_personId: { userId, personId } };
  // ponytail: soft cap, a concurrent double submit can overshoot by one.
  if ((await db.personFollow.count({ where: { userId } })) >= MAX_FOLLOWS) {
    const existing = await db.personFollow.findUnique({ where, select: { id: true } });
    if (!existing) return { error: "limit" };
  }
  try {
    // A re-follow refreshes the snapshot and keeps createdAt (the list's order).
    await db.personFollow.upsert({ where, create: { userId, personId, ...snapshot }, update: snapshot });
  } catch (e) {
    // A concurrent follow of the same person won the insert race: followed either way.
    if (!isDuplicate(e)) throw e;
  }
  return { following: true };
}

/** False signed out, and for a malformed id (no read at all). */
export async function isFollowing(personId: number): Promise<boolean> {
  const id = personIdSchema.safeParse(personId);
  if (!id.success) return false;
  const userId = await currentUserId();
  if (!userId) return false;

  const row = await db.personFollow.findUnique({
    where: { userId_personId: { userId, personId: id.data } },
    select: { id: true },
  });
  return row !== null;
}

/** Every follow of the user (at most MAX_FOLLOWS, give or take a race), most recently followed first. */
export async function getFollowedPeople(): Promise<FollowedPerson[]> {
  const userId = await currentUserId();
  if (!userId) return [];

  return db.personFollow.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { personId: true, name: true, profilePath: true, knownForDepartment: true },
  });
}
