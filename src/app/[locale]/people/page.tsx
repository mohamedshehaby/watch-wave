import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import PeopleView from "@/features/people/PeopleView";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("people.meta"), getLocale()]);
  return buildMetadata({ title: t("peopleTitle"), description: t("peopleDescription"), path: paths.people(), locale });
}

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  return <PeopleView page={parsePage(page)} />;
}
