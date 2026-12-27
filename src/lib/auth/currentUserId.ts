import { cache } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/authOptions";
import db from "@/lib/db";

/**
 * A JWT cannot be revoked, so a password reset ends older sessions by comparison: a session issued
 * (the JWT's `signedInAt` claim, seconds, exposed as `session.issuedAt`; not `iat`, which next-auth
 * refreshes on every session read) before `passwordChangedAt` counts as signed out. Second granularity, so a
 * sign-in in the same second as the reset still works.
 */
export function predatesPasswordChange(issuedAt: number | undefined, passwordChangedAt: Date | null): boolean {
  if (!passwordChangedAt) return false;
  return issuedAt === undefined || issuedAt < Math.floor(passwordChangedAt.getTime() / 1000);
}

/** The signed-in account as its one lookup reads it: the id, and whether the email has been verified. */
export type CurrentAccount = { id: string; emailVerified: boolean };

/**
 * `currentUserId()` with the one more column a caller may need from the same row, so asking costs no second
 * query. Tuner's relay asks: sign-up is open, so it serves only an account whose email is verified.
 */
export const currentAccount = cache(async (): Promise<CurrentAccount | null> => {
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id) return null;
  // Still read the row: null when the account was deleted while this JWT lives on.
  const user = await db.user.findUnique({ where: { id }, select: { id: true, passwordChangedAt: true, emailVerified: true } });
  if (!user || predatesPasswordChange(session.issuedAt, user.passwordChangedAt)) return null;
  return { id: user.id, emailVerified: !!user.emailVerified };
});

export const currentUserId = cache(async (): Promise<string | null> => (await currentAccount())?.id ?? null);
