import type { Metadata } from "next";
import HistoryView from "@/features/history/HistoryView";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";

export const dynamic = "force-dynamic";
export const metadata: Metadata = buildMetadata({ title: "Your history" });

// No loading.tsx: the signed-out redirect must stay a real 307.
export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string | string[]; page?: string }>;
}) {
  const { year, page } = await searchParams;
  return <HistoryView year={year} page={parsePage(page)} />;
}
