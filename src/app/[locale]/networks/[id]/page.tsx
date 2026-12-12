import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import NetworkView from "@/features/series/NetworkView";
import { buildMetadata, SITE_NAME } from "@/lib/metadata";
import { parseId, parsePage } from "@/lib/params";
import { getNetwork } from "@/lib/tmdb/networks";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const [t, locale] = await Promise.all([getTranslations("series.meta"), getLocale()]);
  const networkId = parseId(id);
  if (networkId === null) return buildMetadata({ title: t("networkFallback"), locale });

  // Never throw from metadata: an unknown network still lets the page body
  // call notFound().
  const network = await getNetwork(networkId).catch(() => null);
  if (!network) return buildMetadata({ title: t("networkFallback"), locale });

  return buildMetadata({
    title: t("networkTitle", { name: network.name }),
    description: t("networkDescription", { name: network.name, site: SITE_NAME }),
    path: paths.network(networkId),
    locale,
  });
}

export default async function NetworkPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page } = await searchParams;

  const networkId = parseId(id);
  if (networkId === null) notFound();

  return <NetworkView networkId={networkId} page={parsePage(page)} />;
}
