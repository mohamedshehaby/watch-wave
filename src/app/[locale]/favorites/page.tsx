import FavoritesView from "@/features/favorites/FavoritesView";
import { parseLibraryFind } from "@/lib/libraryFind";

export const dynamic = "force-dynamic";

export default async function FavoritesPage({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  return <FavoritesView find={parseLibraryFind(await searchParams)} />;
}
