import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import HistoryView from "@/features/history/HistoryView";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";

export const dynamic = "force-dynamic";

// A personal page: only its title is translated (no `path`, so no language alternates).
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("stats.meta"), getLocale()]);
  return buildMetadata({ title: t("history"), locale });
}

// No loading.tsx: the signed-out redirect must stay a real 307.
export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string | string[]; page?: string }>;
}) {
  const { year, page } = await searchParams;
  return <HistoryView year={year} page={parsePage(page)} />;
}
