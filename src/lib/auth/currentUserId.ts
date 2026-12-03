import { cache } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/authOptions";
import db from "@/lib/db";

export const currentUserId = cache(async (): Promise<string | null> => {
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id) return null;
  // Still read the row: null when the account was deleted while this JWT lives on.
  const user = await db.user.findUnique({ where: { id }, select: { id: true } });
  return user?.id ?? null;
});
