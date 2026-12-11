import StatsView from "@/features/stats/StatsView";
import { buildMetadata } from "@/lib/metadata";

// No loading.tsx: the DB-only sections paint with the page and only the TMDB-backed ones stream,
// each in its own Suspense inside the view.
export const dynamic = "force-dynamic";
export const metadata = buildMetadata({ title: "Your stats" });

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string | string[] }>;
}) {
  const { year } = await searchParams;
  return <StatsView year={year} />;
}
