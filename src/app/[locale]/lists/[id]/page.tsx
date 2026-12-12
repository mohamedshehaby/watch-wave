import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import ListView from "@/features/lists/ListView";
import { buildMetadata } from "@/lib/metadata";
import { parseLibraryFind } from "@/lib/libraryFind";
import { parsePage } from "@/lib/params";

export const dynamic = "force-dynamic";
// Generic on purpose: a list's name is private, and metadata must not read the database or throw.
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("lists.meta"), getLocale()]);
  return buildMetadata({ title: t("list"), locale });
}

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
