import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import { toLocale } from "@/i18n/href";
import {
  breadcrumbJsonLd,
  episodeJsonLd,
  movieJsonLd,
  personJsonLd,
  seasonJsonLd,
  serializeJsonLd,
  seriesJsonLd,
  type JsonLd,
} from "@/lib/jsonLd";
import { siteUrl, SITE_NAME } from "@/lib/metadata";
import type { MovieDetails } from "@/lib/types/movie";
import type { Person } from "@/lib/types/person";
import type { Episode, Season, TvShowDetails } from "@/lib/types/series";

// Structured data for search engines: invisible, built from the details the view already fetched (no
// TMDB request, no request API: these pages are cached for everyone).

function Script({ data }: { data: JsonLd }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}

export async function MovieJsonLd({ movie }: { movie: MovieDetails }) {
  return <Script data={movieJsonLd(movie, toLocale(await getLocale()), siteUrl())} />;
}

export async function SeriesJsonLd({ show }: { show: TvShowDetails }) {
  return <Script data={seriesJsonLd(show, toLocale(await getLocale()), siteUrl())} />;
}

// The trail the page's own Breadcrumbs show: series, season, then the episode. No "Series" crumb: `/series`
// without `?list=` is a 404, and every crumb must be a real page.
const seasonTrail = (show: TvShowDetails, season: Season) => [
  { name: show.title, path: paths.seriesDetails(show.id) },
  { name: season.name, path: paths.season(show.id, season.seasonNumber) },
];

export async function SeasonJsonLd({ show, season }: { show: TvShowDetails; season: Season }) {
  const locale = toLocale(await getLocale());
  return (
    <>
      <Script data={seasonJsonLd(show, season, locale, siteUrl())} />
      <Script data={breadcrumbJsonLd(seasonTrail(show, season), locale, siteUrl())} />
    </>
  );
}

/** `episode` is the one the page shows: after `withSeasonText`, so its blank text is already filled. */
export async function EpisodeJsonLd({ show, season, episode }: { show: TvShowDetails; season: Season; episode: Episode }) {
  const locale = toLocale(await getLocale());
  const trail = [
    ...seasonTrail(show, season),
    { name: episode.name, path: paths.episode(show.id, season.seasonNumber, episode.episodeNumber) },
  ];
  return (
    <>
      <Script data={episodeJsonLd(show, season, episode, locale, siteUrl())} />
      <Script data={breadcrumbJsonLd(trail, locale, siteUrl())} />
    </>
  );
}

export async function PersonJsonLd({ person }: { person: Person }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("common.nav")]);
  const trail = [
    { name: SITE_NAME, path: paths.home() },
    { name: t("people"), path: paths.people() },
    { name: person.name, path: paths.person(person.id) },
  ];
  return (
    <>
      <Script data={personJsonLd(person, toLocale(locale), siteUrl())} />
      <Script data={breadcrumbJsonLd(trail, toLocale(locale), siteUrl())} />
    </>
  );
}
