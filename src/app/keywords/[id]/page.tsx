import { notFound } from "next/navigation";
import KeywordView from "@/features/media/KeywordView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1. D replaces this with `@/lib/params`. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function KeywordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string; page?: string }>;
}) {
  const { id } = await params;
  const { type, page } = await searchParams;

  // Validate the raw string first: Number() accepts full JS numeric-literal
  // syntax, so "1e1" would otherwise pass as 10 and resolve the wrong keyword.
  if (!/^\d+$/.test(id)) notFound();

  // Per spec §3.3 the type defaults to "movie"; an unknown value falls back to it
  // rather than 404ing, matching the trending page's rule for unknown params.
  return (
    <KeywordView
      keywordId={Number(id)}
      mediaType={type === "tv" ? "tv" : "movie"}
      page={parsePage(page)}
    />
  );
}
