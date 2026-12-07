import { Prisma } from "@prisma/client";
import db from "@/lib/db";
import type { LibraryFind } from "@/lib/libraryFind";

// The database half of src/lib/libraryFind.ts. Deliberately not a "use server" file: callers pass the scope.

/** Prisma's `contains` and a raw ILIKE both leave `%`, `_` and `\` as LIKE syntax, so escape what the user typed. */
const literal = (q: string) => q.replace(/[\\%_]/g, "\\$&");

/** The Prisma filter for `find`; `{}` when it filters nothing, so the default query is unchanged. */
export const findWhere = ({ q, type }: LibraryFind) => ({
  ...(type && { mediaType: type }),
  ...(q && { title: { contains: literal(q), mode: "insensitive" as const } }),
});

/**
 * Rows in title order, A to Z ignoring case. Raw because the database's collation is C.UTF-8 (byte order:
 * "Zebra" before "apple", "Élite" last) and Prisma cannot name another one. `from` is the table and its
 * ownership conditions (`"Rating" WHERE "userId" = …`); the filter must stay equal to findWhere's.
 */
export function rowsByTitle<T>(
  from: Prisma.Sql,
  { q, type }: LibraryFind,
  { take, skip = 0 }: { take?: number; skip?: number } = {},
): Promise<T[]> {
  return db.$queryRaw<T[]>`
    SELECT * FROM ${from}
    ${type ? Prisma.sql`AND "mediaType" = ${type}` : Prisma.empty}
    ${q ? Prisma.sql`AND "title" ILIKE ${`%${literal(q)}%`}` : Prisma.empty}
    ORDER BY "title" COLLATE "en-x-icu", "id"
    ${take === undefined ? Prisma.empty : Prisma.sql`LIMIT ${take}::bigint OFFSET ${skip}::bigint`}`;
}
