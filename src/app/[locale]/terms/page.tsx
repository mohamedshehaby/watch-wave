import React from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { paths } from "@/app/paths";
import LegalPage from "@/features/legal/LegalPage";
import { toLocale } from "@/i18n/href";
import { buildMetadata } from "@/lib/metadata";

export async function generateMetadata({ params }: PageProps<"/[locale]/terms">): Promise<Metadata> {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "legal.terms" });
  return buildMetadata({ title: t("title"), description: t("description"), path: paths.terms(), locale });
}

export default async function TermsPage({ params }: PageProps<"/[locale]/terms">) {
  const locale = toLocale((await params).locale);
  // A static page: next-intl needs the locale set here to prerender it.
  setRequestLocale(locale);
  return <LegalPage page="terms" locale={locale} />;
}
