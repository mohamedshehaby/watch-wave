import PickView from "@/features/pick/PickView";
import { buildMetadata } from "@/lib/metadata";
import { parsePickQuery } from "@/lib/pick";

// No loading.tsx: signed out this is a real 307. The slow part streams in PickView's own Suspense.
export const dynamic = "force-dynamic";
export const metadata = buildMetadata({ title: "Pick something to watch" });

export default async function PickPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <PickView query={parsePickQuery(await searchParams)} />;
}
