import { z } from "zod";

// Coerce, never reject: a bound that throws would also block removing a row
// TMDB itself serves with a long title or an odd poster path.
export const TMDB_PATH = /^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|svg)$/;

export const titleSchema = z.string().min(1).transform((s) => s.slice(0, 300));

export const posterPathSchema = z.string().regex(TMDB_PATH).nullable().catch(null);

/** Postgres `integer`'s ceiling: a larger id or count would reach the database and throw there. */
export const INT4_MAX = 2147483647;
/**
 * A row count a client may ask for: a positive 32-bit integer. No smaller ceiling on purpose: the home row asks
 * for as many favorites as it has low ratings to skip, and the caller could read every own row anyway.
 */
export const takeSchema = z.number().int().min(1).max(INT4_MAX);
