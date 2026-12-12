import type { Metadata } from "next";
import UpcomingView from "@/features/upcoming/UpcomingView";
import { buildMetadata } from "@/lib/metadata";
import { getLocale, getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("library.meta.upcoming"), getLocale()]);
  return buildMetadata({ title: t("title"), locale });
}

export default function UpcomingPage() {
  return <UpcomingView />;
}
