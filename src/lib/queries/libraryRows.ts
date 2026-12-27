import { Prisma } from "@prisma/client";
import type { Locale } from "@/i18n/routing";
import db from "@/lib/db";
import type { LibraryFind } from "@/lib/libraryFind";
import type { MediaType } from "@/lib/types";

// The database half of src/lib/libraryFind.ts. Deliberately not a "use server" file: callers pass the scope.
//
// Two ways to read a library table, and which one a read takes is isRaw's answer:
// - Prisma, for everything that is not a search or title order. Its only filter is typeWhere, so those queries
//   are what they were before "Find in your library" existed.
// - Raw SQL (rawRows, rawCount), for a search (`q`) and for title order. A search also looks in TitleName,
//   TMDB's title per language, which Prisma cannot join (no relation: many rows, many names); title order needs
//   a collation Prisma cannot name. `q` is matched in titleMatches and nowhere else, so rows, counts and the
//   notes page cannot disagree about what matches. The type filter is the one thing both ways have: keep
//   typeWhere and filterSql equal.
//
// A raw `from` is the table aliased `r` and its ownership conditions: `"Rating" r WHERE r."userId" = …`.

/** Whether this find needs the raw queries. */
export const isRaw = ({ q, sort }: LibraryFind) => Boolean(q) || sort === "title";

/** The Prisma filter of a find that is not a search; `{}` when it filters nothing, so the default query is unchanged. */
export const typeWhere = (type?: MediaType) => ({ ...(type && { mediaType: type }) });

/** "Contains `q`" for an ILIKE, which leaves `%`, `_` and `\` as LIKE syntax, so what the user typed is escaped. */
export const containsPattern = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

/**
 * Row `r` matches a search when its stored title, or TMDB's title for it in any language, contains `q`,
 * ignoring case. The stored title is in the language of the page it was saved from.
 */
export const titleMatches = (q: string) => Prisma.sql`(r."title" ILIKE ${containsPattern(q)} OR EXISTS (
    SELECT 1 FROM "TitleName" n
    WHERE n."mediaType" = r."mediaType" AND n."tmdbId" = r."tmdbId" AND n."title" ILIKE ${containsPattern(q)}))`;

const filterSql = ({ q, type }: LibraryFind) => Prisma.sql`
    ${type ? Prisma.sql`AND r."mediaType" = ${type}` : Prisma.empty}
    ${q ? Prisma.sql`AND ${titleMatches(q)}` : Prisma.empty}`;

/** A Prisma `orderBy` list of plain columns, which rawRows turns into the same ORDER BY. */
type OrderBy = Partial<Record<string, "asc" | "desc">>[];

const orderSql = (orderBy: OrderBy) =>
  Prisma.raw(
    orderBy
      .flatMap((field) => Object.entries(field))
      .map(([column, dir]) => {
        // Column names come from the action files, never from a request; still, only a bare identifier is spliced.
        if (!/^[A-Za-z]+$/.test(column)) throw new Error("Not a column name");
        return `r."${column}" ${dir === "asc" ? "ASC" : "DESC"}`;
      })
      .join(", "),
  );

/**
 * Rows the find matches, in its order. Title order is A to Z ignoring case, by TMDB's title in the page's
 * language when TitleName has one (what the card shows), else by the stored title. The collation is named
 * because the database's is C.UTF-8 (byte order: "Zebra" before "apple", "Élite" last). Any other order is
 * `orderBy`, the one the Prisma query of the same read uses.
 */
export function rawRows<T>(
  from: Prisma.Sql,
  find: LibraryFind,
  locale: Locale,
  orderBy: OrderBy,
  { take, skip = 0 }: { take?: number; skip?: number } = {},
): Promise<T[]> {
  const order =
    find.sort === "title"
      ? Prisma.sql`COALESCE((
          SELECT n."title" FROM "TitleName" n
          WHERE n."mediaType" = r."mediaType" AND n."tmdbId" = r."tmdbId" AND n."locale" = ${locale}
        ), r."title") COLLATE "en-x-icu", r."id"`
      : orderSql(orderBy);
  return db.$queryRaw<T[]>`
    SELECT r.* FROM ${from}
    ${filterSql(find)}
    ORDER BY ${order}
    ${take === undefined ? Prisma.empty : Prisma.sql`LIMIT ${take}::bigint OFFSET ${skip}::bigint`}`;
}

/** How many rows the find matches: rawRows' filter, so a page and its total always agree. */
export async function rawCount(from: Prisma.Sql, find: LibraryFind): Promise<number> {
  const [{ total }] = await db.$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS "total" FROM ${from}
    ${filterSql(find)}`;
  return total;
}
