import React from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import ImportView from "@/features/import/ImportView";
import { buildMetadata } from "@/lib/metadata";

// Signed-in only and reads the session; no loading.tsx, so the signed-out redirect stays a real 307.
export const dynamic = "force-dynamic";

// A personal page: only the title is translated, and no `path` (it is not indexed).
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("import.meta"), getLocale()]);
  return buildMetadata({ title: t("title"), locale });
}

export default function ImportPage() {
  return <ImportView />;
}
