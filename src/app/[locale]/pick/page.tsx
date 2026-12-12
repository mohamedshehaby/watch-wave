import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import PickView from "@/features/pick/PickView";
import { buildMetadata } from "@/lib/metadata";
import { parsePickQuery } from "@/lib/pick";

// No loading.tsx: signed out this is a real 307. The slow part streams in PickView's own Suspense.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("pick.meta"), getLocale()]);
  return buildMetadata({ title: t("title"), locale });
}

export default async function PickPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <PickView query={parsePickQuery(await searchParams)} />;
}
