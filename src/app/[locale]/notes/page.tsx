import type { Metadata } from "next";
import NotesView from "@/features/notes/NotesView";
import { buildMetadata } from "@/lib/metadata";
import { cleanNotesQuery } from "@/lib/notes";
import { parsePage } from "@/lib/params";

export const dynamic = "force-dynamic";

// Static on purpose: neither a note nor a search may reach the metadata.
export const metadata: Metadata = buildMetadata({ title: "Your notes" });

// No loading.tsx: the signed-out redirect must stay a real 307.
export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string }>;
}) {
  const { q, page } = await searchParams;
  return <NotesView q={typeof q === "string" ? cleanNotesQuery(q) : ""} page={parsePage(page)} />;
}
