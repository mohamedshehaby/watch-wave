import ListView from "@/features/lists/ListView";
import { buildMetadata } from "@/lib/metadata";
import { parseLibraryFind } from "@/lib/libraryFind";
import { parsePage } from "@/lib/params";

export const dynamic = "force-dynamic";
// Generic on purpose: a list's name is private, and metadata must not read the database or throw.
export const metadata = buildMetadata({ title: "List" });

export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; [key: string]: string | string[] | undefined }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return <ListView id={id} page={parsePage(query.page)} find={parseLibraryFind(query)} />;
}
