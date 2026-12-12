import type { Metadata } from "next";
import Container from "@/components/Container";
import TrendingView from "@/features/media/TrendingView";
import {
  DEFAULT_TRENDING_TYPE,
  DEFAULT_TRENDING_WINDOW,
  isTrendingType,
  isTrendingWindow,
} from "@/lib/types";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; window?: string }>;
}): Promise<Metadata> {
  const [{ type, window }, t, locale] = await Promise.all([
    searchParams,
    getTranslations("media.trending"),
    getLocale(),
  ]);
  return buildMetadata({
    title: t("title"),
    description: t("metaDescription"),
    // Each type and window is its own page. The defaults (and anything the page falls back from) are left
    // out, because paths.trending writes whatever it is given; so is the page number.
    path: paths.trending({
      type: isTrendingType(type) && type !== DEFAULT_TRENDING_TYPE ? type : undefined,
      window: isTrendingWindow(window) && window !== DEFAULT_TRENDING_WINDOW ? window : undefined,
    }),
    locale,
  });
}

export default async function TrendingPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; window?: string; page?: string }>;
}) {
  const { type, window, page } = await searchParams;
  const t = await getTranslations("media.trending");

  // Spec §3.3: an unknown type/window falls back to the default, never 404s.
  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{t("title")}</h1>
      <TrendingView
        type={isTrendingType(type) ? type : DEFAULT_TRENDING_TYPE}
        window={isTrendingWindow(window) ? window : DEFAULT_TRENDING_WINDOW}
        page={parsePage(page)}
      />
    </Container>
  );
}
