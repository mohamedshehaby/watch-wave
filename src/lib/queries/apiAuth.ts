"use server";
import db from "@/lib/db";
import type { User } from "@prisma/client";

import { cache } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/authOptions";
import { predatesPasswordChange } from "@/lib/auth/currentUserId";

// Never expose the bcrypt hash: this result is serialised to the browser by useCurrentUser.
// `hasPassword` says whether this is a credentials account (drives the verify-email banner).
export type CurrentUser = Omit<User, "hashedPassword"> & { hasPassword: boolean };

const getCachedCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;

  if (!id) {
    return null;
  }

  // Null (not a redirect) when the row is gone, e.g. the account was deleted
  // in another browser: the caller treats it as signed out and keeps a way out.
  const row = await db.user.findUnique({ where: { id } });
  if (!row || predatesPasswordChange(session.issuedAt, row.passwordChangedAt)) return null;
  const { hashedPassword, ...user } = row;
  return { ...user, hasPassword: !!hashedPassword };
});

// "use server" files may only export async functions, so wrap the cached fn.
export async function getCurrentUser(): Promise<CurrentUser | null> {
  return getCachedCurrentUser();
}
