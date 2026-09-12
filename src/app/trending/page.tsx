import Container from "@/components/Container";
import TrendingView from "@/features/media/TrendingView";
import {
  DEFAULT_TRENDING_TYPE,
  DEFAULT_TRENDING_WINDOW,
  isTrendingType,
  isTrendingWindow,
} from "@/lib/types";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1.
 * D replaces this with @/lib/params. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function TrendingPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; window?: string; page?: string }>;
}) {
  const { type, window, page } = await searchParams;

  // Spec §3.3: an unknown type/window falls back to the default, never 404s.
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Trending</h1>
      <TrendingView
        type={isTrendingType(type) ? type : DEFAULT_TRENDING_TYPE}
        window={isTrendingWindow(window) ? window : DEFAULT_TRENDING_WINDOW}
        page={parsePage(page)}
      />
    </Container>
  );
}
