import { z } from "zod";
import { IMDB_ID, IMPORT_BATCH, MAX_IMPORT_ROWS, NAME_MAX, TMDB_ID_MAX } from "@/lib/libraryImport";

// What importRows accepts. Server only: importing this from a client component would ship zod to the browser.

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const common = {
  row: z.number().int().min(2).max(MAX_IMPORT_ROWS + 1),
  rating: z.number().int().min(1).max(10).optional(),
  date: day.optional(),
};

export const importInputSchema = z
  .object({
    target: z.enum(["ratings", "watched", "watchlist"]),
    rows: z
      .array(
        z.union([
          z.object({ ...common, imdbId: z.string().regex(IMDB_ID), tv: z.boolean().optional() }),
          z.object({ ...common, tmdbId: z.number().int().min(1).max(TMDB_ID_MAX), mediaType: z.enum(["movie", "tv"]) }),
          z.object({ ...common, name: z.string().trim().min(1).max(NAME_MAX), year: z.number().int().min(1870).max(2100).optional() }),
        ]),
      )
      .min(1)
      .max(IMPORT_BATCH),
  })
  .refine(({ target, rows }) => target !== "ratings" || rows.every((r) => r.rating !== undefined), {
    message: "A ratings row needs a rating",
  });
