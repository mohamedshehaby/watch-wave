import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import NotesView from "@/features/notes/NotesView";
import { buildMetadata } from "@/lib/metadata";
import { cleanNotesQuery } from "@/lib/notes";
import { parsePage } from "@/lib/params";

export const dynamic = "force-dynamic";

// The same for every request on purpose: neither a note nor a search may reach the metadata.
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("notes.meta"), getLocale()]);
  return buildMetadata({ title: t("title"), locale });
}

// No loading.tsx: the signed-out redirect must stay a real 307.
export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string }>;
}) {
  const { q, page } = await searchParams;
  return <NotesView q={typeof q === "string" ? cleanNotesQuery(q) : ""} page={parsePage(page)} />;
}
