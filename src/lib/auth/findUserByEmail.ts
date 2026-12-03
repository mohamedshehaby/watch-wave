import db from "@/lib/db";

export interface EmailAccount {
  id: string;
  name: string;
  email: string;
  image: string | null;
  hashedPassword: string | null;
}

/**
 * The one way an email becomes an account, shared by sign-in, password reset and the sign-up check, so
 * they always agree. New accounts are stored lowercased, older ones as typed, and Postgres @unique is
 * case-sensitive, so case variants can coexist: match lower() on both sides (not Prisma's insensitive
 * mode, whose ILIKE would treat `_` in an address as a wildcard) and pick deterministically, password
 * rows first, then the oldest. Exactly one query whether or not anything matches, so timing does not
 * reveal existence.
 * ponytail: lower("email") cannot use the unique index; add an expression index if the table grows large.
 */
export async function findUserByEmail(email: string): Promise<EmailAccount | null> {
  const rows = await db.$queryRaw<EmailAccount[]>`
    SELECT "id", "name", "email", "image", "hashedPassword" FROM "User"
    WHERE lower("email") = lower(${email.trim()})
    ORDER BY ("hashedPassword" IS NULL), "createdAt" ASC LIMIT 1`;
  return rows[0] ?? null;
}
