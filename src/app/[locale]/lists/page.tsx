import ListsView from "@/features/lists/ListsView";
import { buildMetadata } from "@/lib/metadata";

// No loading.tsx here: it would also wrap /lists/[id] and turn its notFound() into a 200.
export const dynamic = "force-dynamic";
export const metadata = buildMetadata({ title: "Your lists" });

export default function ListsPage() {
  return <ListsView />;
}
