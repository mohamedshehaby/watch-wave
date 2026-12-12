import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import ListsView from "@/features/lists/ListsView";
import { buildMetadata } from "@/lib/metadata";

// No loading.tsx here: it would also wrap /lists/[id] and turn its notFound() into a 200.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("lists.meta"), getLocale()]);
  return buildMetadata({ title: t("lists"), locale });
}

export default function ListsPage() {
  return <ListsView />;
}
