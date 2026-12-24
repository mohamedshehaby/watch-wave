import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import { toLocale } from "@/i18n/href";
import {
  breadcrumbJsonLd,
  movieJsonLd,
  personJsonLd,
  serializeJsonLd,
  seriesJsonLd,
  type JsonLd,
} from "@/lib/jsonLd";
import { siteUrl, SITE_NAME } from "@/lib/metadata";
import type { MovieDetails } from "@/lib/types/movie";
import type { Person } from "@/lib/types/person";
import type { TvShowDetails } from "@/lib/types/series";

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
