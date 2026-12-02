"use server";
import db from "@/lib/db";
import type { User } from "@prisma/client";

import { cache } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/authOptions";

// Never expose the bcrypt hash: this result is serialised to the browser by useCurrentUser.
export type CurrentUser = Omit<User, "hashedPassword">;

const getCachedCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getServerSession(authOptions);

  if (!session || !session.user) {
    return null;
  }

  // Null (not a redirect) when the row is gone, e.g. the account was deleted
  // in another browser: the caller treats it as signed out and keeps a way out.
  return db.user.findUnique({
    where: {
      email: session.user.email || "",
    },
    omit: { hashedPassword: true },
  });
});

// "use server" files may only export async functions, so wrap the cached fn.
export async function getCurrentUser(): Promise<CurrentUser | null> {
  return getCachedCurrentUser();
}
