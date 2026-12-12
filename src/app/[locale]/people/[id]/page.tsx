import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import PersonView from "@/features/people/PersonView";
import { buildMetadata } from "@/lib/metadata";
import { getPerson } from "@/lib/tmdb/people";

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
  return buildMetadata({ title: person.name, description: person.biography, path: paths.person(person.id), locale });
}

export default async function PersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PersonView id={id} />;
}
