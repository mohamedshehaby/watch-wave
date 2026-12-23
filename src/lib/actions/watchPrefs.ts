"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { toLocale } from "@/i18n/href";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { PROVIDER_REGION, getProviderCatalogue, getProviderRegions, getWhereToWatch } from "@/lib/tmdb/providers";
import { MAX_SERVICES, prefsOf, regionName, type ServiceOption } from "@/lib/whereToWatch";
import type { Unauthenticated, WatchProvider, WatchProviders } from "@/lib/types";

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

export interface PersonalWhereToWatch {
  /** The offers in the user's country (the United States when they saved none). */
  providers: WatchProviders;
  /** The country's name in `locale`, named here because Node's and the browser's ICU can differ. */
  country: string;
  /** False when the user saved no country. */
  saved: boolean;
  /** Their services that carry the title; null when they have no services. */
  yours: WatchProvider[] | null;
}

const titleSchema = z.object({ mediaType: z.enum(["movie", "tv"]), tmdbId: z.number().int().positive() });

/**
 * A detail page's "Where to watch" for the signed-in user. The page's own section is the signed-out one
 * (cached, the same for everyone); the browser asks for this and swaps it in. Null signed out. The locale is
 * the page's, passed in because an action has none.
 */
export async function getPersonalWhereToWatch(
  mediaType: "movie" | "tv",
  tmdbId: number,
  locale: string,
): Promise<PersonalWhereToWatch | null> {
  const title = titleSchema.parse({ mediaType, tmdbId });
  const user = await getCurrentUser();
  if (!user) return null;
  const prefs = prefsOf(user);
  const { providers, yours } = await getWhereToWatch(title.mediaType, title.tmdbId, prefs);
  return {
    providers,
    country: regionName(prefs?.region ?? PROVIDER_REGION, toLocale(locale)),
    saved: prefs !== null,
    yours,
  };
}
