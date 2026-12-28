import { paths } from "@/app/paths";
import { localizeHref } from "@/i18n/href";
import type { Locale } from "@/i18n/routing";
import { posterUrl, profileUrl, stillUrl } from "@/lib/tmdb/images";
import type { MovieDetails } from "@/lib/types/movie";
import type { Person } from "@/lib/types/person";
import type { Episode, Season, TvShowDetails } from "@/lib/types/series";

// schema.org structured data, built only from what a page already fetched. Pure: `base` is `siteUrl()`.
// A field TMDB left blank is left out (never null or ""), and a rating is only ever TMDB's own average
// with its vote count.

export type JsonLd = Record<string, unknown>;

/** Drops undefined, null, "" and empty arrays, so a missing fact is simply absent. */
function compact(fields: Record<string, unknown>): JsonLd {
  return Object.fromEntries(
    Object.entries(fields).filter(([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0)),
  );
}

const pageUrl = (base: string, path: string, locale: Locale) => `${base}${localizeHref(path, locale)}`;

function aggregateRating(rating: number, voteCount: number | undefined) {
  if (!voteCount || voteCount <= 0 || !(rating > 0)) return undefined;
  return {
    "@type": "AggregateRating",
    ratingValue: Math.round(rating * 10) / 10,
    bestRating: 10,
    worstRating: 0.5,
    ratingCount: voteCount,
  };
}

export function movieJsonLd(movie: MovieDetails, locale: Locale, base: string): JsonLd {
  return compact({
    "@context": "https://schema.org",
    "@type": "Movie",
    name: movie.title,
    alternateName: movie.originalTitle !== movie.title ? movie.originalTitle : undefined,
    url: pageUrl(base, paths.movieDetails(movie.id), locale),
    inLanguage: locale,
    description: movie.overview?.trim(),
    image: posterUrl(movie.posterPath, "w500"),
    datePublished: movie.releaseDate,
    genre: movie.genres,
    duration: movie.runtime ? `PT${movie.runtime}M` : undefined,
    aggregateRating: aggregateRating(movie.rating, movie.voteCount),
  });
}

export function seriesJsonLd(show: TvShowDetails, locale: Locale, base: string): JsonLd {
  return compact({
    "@context": "https://schema.org",
    "@type": "TVSeries",
    name: show.title,
    alternateName: show.originalTitle !== show.title ? show.originalTitle : undefined,
    url: pageUrl(base, paths.seriesDetails(show.id), locale),
    inLanguage: locale,
    description: show.overview?.trim(),
    image: posterUrl(show.posterPath, "w500"),
    startDate: show.releaseDate,
    genre: show.genres,
    numberOfSeasons: show.numberOfSeasons || undefined,
    numberOfEpisodes: show.numberOfEpisodes || undefined,
    creator: show.creators.map((c) => ({
      "@type": "Person",
      name: c.name,
      url: pageUrl(base, paths.person(c.id), locale),
    })),
    aggregateRating: aggregateRating(show.rating, show.voteCount),
  });
}

const seriesRef = (show: TvShowDetails, locale: Locale, base: string) =>
  compact({ "@type": "TVSeries", name: show.title, url: pageUrl(base, paths.seriesDetails(show.id), locale) });

// Season 0 (TMDB's "Specials") is a page like any other season, so it is described the same way, number included.
export function seasonJsonLd(show: TvShowDetails, season: Season, locale: Locale, base: string): JsonLd {
  return compact({
    "@context": "https://schema.org",
    "@type": "TVSeason",
    name: season.name,
    url: pageUrl(base, paths.season(show.id, season.seasonNumber), locale),
    inLanguage: locale,
    description: season.overview?.trim(),
    image: posterUrl(season.posterPath, "w500"),
    datePublished: season.airDate,
    seasonNumber: season.seasonNumber,
    numberOfEpisodes: season.episodeCount || undefined,
    partOfSeries: seriesRef(show, locale, base),
  });
}

// No aggregateRating: `Episode` carries TMDB's average but not its vote count.
export function episodeJsonLd(
  show: TvShowDetails,
  season: Season,
  episode: Episode,
  locale: Locale,
  base: string,
): JsonLd {
  return compact({
    "@context": "https://schema.org",
    "@type": "TVEpisode",
    name: episode.name,
    url: pageUrl(base, paths.episode(show.id, season.seasonNumber, episode.episodeNumber), locale),
    inLanguage: locale,
    description: episode.overview?.trim(),
    image: stillUrl(episode.stillPath, "original"),
    datePublished: episode.airDate,
    episodeNumber: episode.episodeNumber,
    partOfSeason: compact({
      "@type": "TVSeason",
      name: season.name,
      seasonNumber: season.seasonNumber,
      url: pageUrl(base, paths.season(show.id, season.seasonNumber), locale),
    }),
    partOfSeries: seriesRef(show, locale, base),
  });
}

// No jobTitle: TMDB's department is an English code ("Acting") in every language.
export function personJsonLd(person: Person, locale: Locale, base: string): JsonLd {
  return compact({
    "@context": "https://schema.org",
    "@type": "Person",
    name: person.name,
    url: pageUrl(base, paths.person(person.id), locale),
    description: person.biography.trim(),
    image: profileUrl(person.profilePath, "h632"),
    birthDate: person.birthday,
    deathDate: person.deathday,
    birthPlace: person.placeOfBirth ? { "@type": "Place", name: person.placeOfBirth } : undefined,
  });
}

/**
 * A trail of real pages, first to last; `path` is a locale-free `paths.*` href. A crumb with a blank name
 * (an episode TMDB has no name for) is left out: an item must have its name.
 */
export function breadcrumbJsonLd(trail: { name: string; path: string }[], locale: Locale, base: string): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail
      .filter((crumb) => crumb.name?.trim())
      .map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.name,
        item: pageUrl(base, crumb.path, locale),
      })),
  };
}

/**
 * JSON for a `<script type="application/ld+json">`. "<" is escaped so TMDB text holding "</script>" or
 * "<!--" cannot end or comment out the element; U+2028/2029 too, which older parsers read as line ends.
 */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
