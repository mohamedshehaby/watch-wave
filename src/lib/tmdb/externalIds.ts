import { tmdbFetch } from "./client";
import type { RawExternalIds } from "./types.raw";
import type { ExternalLinks } from "@/lib/types";

const IMDB_BASE = "https://www.imdb.com";
const FACEBOOK_BASE = "https://www.facebook.com";
const INSTAGRAM_BASE = "https://www.instagram.com";
/** Twitter handles resolve on x.com; TMDB still calls the field twitter_id. */
const X_BASE = "https://x.com";

/** TMDB sends "" (not null) for some person services, so blank-after-trim counts as absent. */
function handle(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function serviceUrl(base: string, value: string | null | undefined): string | null {
  const id = handle(value);
  return id ? `${base}/${id}` : null;
}

/** "nm…" is a person, "tt…" a title — decided from the id itself so no caller passes a kind. */
function imdbUrl(value: string | null | undefined): string | null {
  const id = handle(value);
  if (!id) return null;
  return `${IMDB_BASE}/${id.startsWith("nm") ? "name" : "title"}/${id}`;
}

export function mapExternalLinks(
  raw: RawExternalIds,
  homepage: string | null = null,
): ExternalLinks {
  return {
    imdb: imdbUrl(raw.imdb_id),
    facebook: serviceUrl(FACEBOOK_BASE, raw.facebook_id),
    instagram: serviceUrl(INSTAGRAM_BASE, raw.instagram_id),
    twitter: serviceUrl(X_BASE, raw.twitter_id),
    homepage: handle(homepage),
  };
}

/** `homepage` comes from the already-fetched MovieDetails — TMDB does not repeat it here. */
export async function getMovieExternalIds(
  id: string | number,
  homepage: string | null = null,
): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/movie/${id}/external_ids`), homepage);
}

export async function getTvExternalIds(
  id: string | number,
  homepage: string | null = null,
): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/tv/${id}/external_ids`), homepage);
}

/** People have no homepage field in this app's Person type, so none is threaded through. */
export async function getPersonExternalIds(id: string | number): Promise<ExternalLinks> {
  return mapExternalLinks(await tmdbFetch<RawExternalIds>(`/person/${id}/external_ids`));
}
