import type { Metadata } from "next";
import WatchlistView from "@/features/library/WatchlistView";
import { parseWatchlistTab } from "@/features/library/watchlistTabs";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "Watchlist",
  description: "Movies and series you want to watch and have watched.",
});

export default async function WatchlistPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string; services?: string | string[] }>;
}) {
  const { tab, page, services } = await searchParams;
  return (
    <WatchlistView
      tab={parseWatchlistTab(tab)}
      page={parsePage(page)}
      services={services === "mine" ? "mine" : undefined}
    />
  );
}
