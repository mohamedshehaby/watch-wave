import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import PersonView from "@/features/people/PersonView";
import { buildMetadata } from "@/lib/metadata";
import { profileUrl } from "@/lib/tmdb/images";
import { getPerson } from "@/lib/tmdb/people";

// Cached for everyone and rebuilt at most once a day (TMDB's data is cached that long too): no path is built
// ahead of time, each is rendered on its first visit and then served from the cache. Nothing rendered here
// may read the session, cookies, headers or `searchParams`: that would silently make the route dynamic again.
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const [t, locale] = await Promise.all([getTranslations("people.meta"), getLocale()]);
  const person = await getPerson(id).catch(() => null);
  // No path for a person TMDB does not have: the page 404s, so it gets no canonical or alternates.
  if (!person) return buildMetadata({ title: t("personFallback"), locale });
  return buildMetadata({
    title: person.name,
    description: person.biography,
    squareImage: profileUrl(person.profilePath, "h632"),
    path: paths.person(person.id),
    locale,
  });
}

export default async function PersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PersonView id={id} />;
}
