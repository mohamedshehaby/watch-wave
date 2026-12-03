import { z } from "zod";

// Coerce, never reject: a bound that throws would also block removing a row
// TMDB itself serves with a long title or an odd poster path.
export const TMDB_PATH = /^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|svg)$/;

export const titleSchema = z.string().min(1).transform((s) => s.slice(0, 300));

export const posterPathSchema = z.string().regex(TMDB_PATH).nullable().catch(null);
