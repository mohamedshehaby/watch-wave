"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { getProviderCatalogue, getProviderRegions } from "@/lib/tmdb/providers";
import { MAX_SERVICES, type ServiceOption } from "@/lib/whereToWatch";
import type { Unauthenticated } from "@/lib/types";

// ISO 3166-1 alpha-2, upper case.
const regionSchema = z.string().regex(/^[A-Z]{2}$/);
const prefsSchema = z
  .object({
    region: regionSchema.nullable(),
    // TMDB provider ids, stored as Postgres INTEGER.
    providerIds: z.array(z.number().int().positive().max(2 ** 31 - 1)).max(MAX_SERVICES),
  })
  // Ids without a country mean nothing, so the one writer never stores them.
  .refine((prefs) => prefs.region !== null || prefs.providerIds.length === 0);

type Prefs = { region: string | null; providerIds: number[] };

/** Saves (or, with `{ region: null, providerIds: [] }`, clears) the user's country and services. */
export async function setWatchPrefs(input: Prefs): Promise<Prefs | { error: "invalid" } | Unauthenticated> {
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  const { region } = parsed.data;
  // Only a country TMDB has watch data for: the same 24h-cached list the form offers, read after the
  // session check so a signed-out caller never reaches TMDB.
  if (region && !(await getProviderRegions()).includes(region)) return { error: "invalid" };
  // Deduped and sorted: a set, and a canonical /discover cache key.
  const providerIds = Array.from(new Set(parsed.data.providerIds)).sort((a, b) => a - b);
  await db.user.update({ where: { id: userId }, data: { watchRegion: region, watchProviderIds: providerIds } });
  return { region, providerIds };
}

/** The settings form's services list for a country it switched to. Signed in only: not an open TMDB proxy. */
export async function getServiceCatalogue(
  region: string,
): Promise<ServiceOption[] | { error: "invalid" } | Unauthenticated> {
  const parsed = regionSchema.safeParse(region);
  if (!parsed.success) return { error: "invalid" };
  if (!(await currentUserId())) return { error: "unauthenticated" };
  const catalogue = await getProviderCatalogue(parsed.data);
  return catalogue.map(({ id, name, logoPath }) => ({ id, name, logoPath }));
}
