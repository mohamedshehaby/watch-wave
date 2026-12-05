import { tmdbFetch } from "./client";
import type {
  RawProviderList,
  RawProviderRegions,
  RawWatchProvider,
  RawWatchProviderResponse,
} from "./types.raw";
import type { MediaType, WatchProvider, WatchProviders } from "@/lib/types";
import type { WatchPrefs } from "@/lib/whereToWatch";

/**
 * TMDB's watch-providers response is keyed by country. Signed out, and for users with no saved country,
 * this app reads US.
 */
export const PROVIDER_REGION = "US";

const EMPTY_PROVIDERS: WatchProviders = { link: null, flatrate: [], rent: [], buy: [] };

function mapProvider(raw: RawWatchProvider): WatchProvider {
  return {
    id: raw.provider_id,
    name: raw.provider_name,
    logoPath: raw.logo_path,
    priority: raw.display_priority,
  };
}

function mapProviderList(raw: RawWatchProvider[] | undefined): WatchProvider[] {
  return (raw ?? []).map(mapProvider).sort((a, b) => a.priority - b.priority);
}

export function mapWatchProviders(raw: RawWatchProviderResponse, region: string = PROVIDER_REGION): WatchProviders {
  const entry = raw.results[region];
  if (!entry) return EMPTY_PROVIDERS;

  return {
    link: entry.link ?? null,
    flatrate: mapProviderList(entry.flatrate),
    rent: mapProviderList(entry.rent),
    buy: mapProviderList(entry.buy),
  };
}

/**
 * The user's services that carry the title in `region`: included with a subscription (`flatrate`) or free
 * with or without ads (`free`, `ads`). Rentals and purchases never count. Each provider once, by priority.
 */
export function mapServiceOffers(
  raw: RawWatchProviderResponse,
  region: string,
  providerIds: number[],
): WatchProvider[] {
  const entry = raw.results[region];
  if (!entry || providerIds.length === 0) return [];
  const wanted = new Set(providerIds);
  const offers = new Map<number, WatchProvider>();
  for (const offer of [...(entry.flatrate ?? []), ...(entry.free ?? []), ...(entry.ads ?? [])]) {
    if (wanted.has(offer.provider_id) && !offers.has(offer.provider_id)) {
      offers.set(offer.provider_id, mapProvider(offer));
    }
  }
  return Array.from(offers.values()).sort((a, b) => a.priority - b.priority);
}

export interface WhereToWatch {
  providers: WatchProviders;
  /** The user's services that carry it; null when the viewer has no services (or is signed out). */
  yours: WatchProvider[] | null;
}

/** One cached fetch per title: every country is in the same response, so a saved country costs nothing. */
export async function getWhereToWatch(
  mediaType: MediaType,
  id: string | number,
  prefs: WatchPrefs | null,
): Promise<WhereToWatch> {
  const raw = await tmdbFetch<RawWatchProviderResponse>(`/${mediaType}/${id}/watch/providers`);
  const region = prefs?.region ?? PROVIDER_REGION;
  return {
    providers: mapWatchProviders(raw, region),
    yours: prefs?.providerIds.length ? mapServiceOffers(raw, region, prefs.providerIds) : null,
  };
}

export async function getMovieProviders(id: string | number): Promise<WatchProviders> {
  return (await getWhereToWatch("movie", id, null)).providers;
}

export async function getTvShowProviders(id: string | number): Promise<WatchProviders> {
  return (await getWhereToWatch("tv", id, null)).providers;
}

/** The ISO 3166-1 codes of the countries TMDB has watch data for. */
export async function getProviderRegions(): Promise<string[]> {
  const raw = await tmdbFetch<RawProviderRegions>("/watch/providers/regions");
  return raw.results.map((r) => r.iso_3166_1);
}

/** A country's movie and tv providers merged, each once, in that country's display order. */
export async function getProviderCatalogue(region: string): Promise<WatchProvider[]> {
  const lists = await Promise.all([
    tmdbFetch<RawProviderList>("/watch/providers/movie", { watch_region: region }),
    tmdbFetch<RawProviderList>("/watch/providers/tv", { watch_region: region }),
  ]);
  const catalogue = new Map<number, WatchProvider>();
  for (const list of lists) {
    for (const raw of list.results) {
      if (catalogue.has(raw.provider_id)) continue;
      catalogue.set(raw.provider_id, {
        ...mapProvider(raw),
        priority: raw.display_priorities?.[region] ?? raw.display_priority,
      });
    }
  }
  return Array.from(catalogue.values()).sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
}
