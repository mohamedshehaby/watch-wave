import type { Metadata } from "next";
import WatchlistView from "@/features/library/WatchlistView";
import { parseWatchlistTab } from "@/features/library/watchlistTabs";
import { buildMetadata } from "@/lib/metadata";
import { RATED_SORTS, parseLibraryFind } from "@/lib/libraryFind";
import { parsePage } from "@/lib/params";
import { getLocale, getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("library.meta.watchlist"), getLocale()]);
  return buildMetadata({ title: t("title"), description: t("description"), locale });
}

export default async function WatchlistPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string; services?: string | string[]; [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const { page, services } = params;
  const tab = parseWatchlistTab(params.tab);
  return (
    <WatchlistView
      tab={tab}
      page={parsePage(page)}
      services={services === "mine" ? "mine" : undefined}
      find={parseLibraryFind(params, tab === "rated" ? RATED_SORTS : undefined)}
    />
  );
}
