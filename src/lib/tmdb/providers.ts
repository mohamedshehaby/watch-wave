import { tmdbFetch } from "./client";
import type { RawWatchProvider, RawWatchProviderResponse } from "./types.raw";
import type { WatchProvider, WatchProviders } from "@/lib/types";

/** TMDB's watch-providers response is keyed by region; this app only reads US. */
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

export function mapWatchProviders(raw: RawWatchProviderResponse): WatchProviders {
  const region = raw.results[PROVIDER_REGION];
  if (!region) return EMPTY_PROVIDERS;

  return {
    link: region.link ?? null,
    flatrate: mapProviderList(region.flatrate),
    rent: mapProviderList(region.rent),
    buy: mapProviderList(region.buy),
  };
}

export async function getMovieProviders(id: string | number): Promise<WatchProviders> {
  return mapWatchProviders(await tmdbFetch<RawWatchProviderResponse>(`/movie/${id}/watch/providers`));
}

export async function getTvShowProviders(id: string | number): Promise<WatchProviders> {
  return mapWatchProviders(await tmdbFetch<RawWatchProviderResponse>(`/tv/${id}/watch/providers`));
}
