import React, { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import Container from "@/components/Container";
import { PreferencesLoader } from "@/features/profiles/PreferencesSection";
import { localized } from "@/i18n/server";
import { buildMetadata } from "@/lib/metadata";
import { getCurrentUser } from "@/lib/queries/apiAuth";

// Signed-in only and reads the session; no loading.tsx, so the signed-out redirect stays a real 307.
export const dynamic = "force-dynamic";

// A personal page: only the title is translated, and no `path` (it is not indexed).
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("account.welcome"), getLocale()]);
  return buildMetadata({ title: t("metaTitle"), locale });
}

/** Where sign-up lands: the preferences form once, skippable. Both buttons end at the home page. */
export default async function WelcomePage() {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));
  const t = await getTranslations("account.welcome");

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <div className="flex max-w-xl flex-col gap-3">
        <h1 className="text-3xl font-semibold">{t("heading")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </div>
      <Suspense fallback={null}>
        <PreferencesLoader welcome />
      </Suspense>
    </Container>
  );
}
