import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import StatsView from "@/features/stats/StatsView";
import { buildMetadata } from "@/lib/metadata";

// No loading.tsx: the DB-only sections paint with the page and only the TMDB-backed ones stream,
// each in its own Suspense inside the view.
export const dynamic = "force-dynamic";

// A personal page: only its title is translated (no `path`, so no language alternates).
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("stats.meta"), getLocale()]);
  return buildMetadata({ title: t("stats"), locale });
}

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string | string[] }>;
}) {
  const { year } = await searchParams;
  return <StatsView year={year} />;
}
