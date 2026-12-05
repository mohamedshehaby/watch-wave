import { z } from "zod";
import {
  DEFAULT_DISCOVER_QUERY,
  DISCOVER_LANGUAGES,
  DISCOVER_YEAR_MIN,
  type DiscoverQuery,
  type MediaType,
} from "@/lib/types";

/** TMDB refuses /discover pages above 500. */
const MAX_PAGE = 500;

const pageSchema = z.coerce.number().int().min(1).max(MAX_PAGE);
const sortSchema = z.enum(["popularity", "rating", "newest"]);
const minRatingSchema = z.coerce.number().int().min(1).max(9);
const statusSchema = z.enum(["returning", "ended"]);
const servicesSchema = z.literal("mine");
const languageSchema = z
  .string()
  .refine((code) => DISCOVER_LANGUAGES.some((l) => l.code === code));

/** Built per call because "current year + 1" is not a constant. */
function yearSchema() {
  return z.coerce.number().int().min(DISCOVER_YEAR_MIN).max(new Date().getFullYear() + 1);
}

/** Next hands a repeated query param as an array; take the first value. */
function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Turns a route's raw `searchParams` into a DiscoverQuery. Every field is
 * validated on its own with `safeParse`, so one bad value never invalidates
 * the rest and never reaches `notFound()` — spec §3.3: "Invalid filter values
 * are dropped server-side, never notFound()". `status` is a series-only
 * filter and is ignored for movies.
 */
export function parseDiscoverQuery(
  raw: Record<string, string | string[] | undefined>,
  mediaType: MediaType,
): DiscoverQuery {
  const page = pageSchema.safeParse(first(raw.page));
  const sort = sortSchema.safeParse(first(raw.sort));

  const query: DiscoverQuery = {
    page: page.success ? page.data : DEFAULT_DISCOVER_QUERY.page,
    sort: sort.success ? sort.data : DEFAULT_DISCOVER_QUERY.sort,
  };

  const year = yearSchema().safeParse(first(raw.year));
  if (year.success) query.year = year.data;

  const minRating = minRatingSchema.safeParse(first(raw.rating));
  if (minRating.success) query.minRating = minRating.data;

  const language = languageSchema.safeParse(first(raw.lang));
  if (language.success) query.language = language.data;

  const services = servicesSchema.safeParse(first(raw.services));
  if (services.success) query.services = services.data;

  if (mediaType === "tv") {
    const status = statusSchema.safeParse(first(raw.status));
    if (status.success) query.status = status.data;
  }

  return query;
}
