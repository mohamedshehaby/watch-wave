import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import FollowingView from "@/features/following/FollowingView";
import { buildMetadata } from "@/lib/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("people.meta"), getLocale()]);
  return buildMetadata({ title: t("followingTitle"), locale });
}

// No loading.tsx: the signed-out redirect must stay a real 307, and the feed streams behind its own Suspense.
export default function FollowingPage() {
  return <FollowingView />;
}
