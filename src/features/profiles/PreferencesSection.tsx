import React, { Suspense } from "react";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { SettingsCard } from "@/features/profiles/SettingsCard";
import PreferencesForm from "@/features/profiles/PreferencesForm";
import { getPreferences } from "@/lib/actions/preferences";
import { getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";

/** The saved preferences and TMDB's genre catalogues (24h cache, the page's language). */
export async function PreferencesLoader({ welcome = false }: { welcome?: boolean }) {
  const data = await Promise.all([getPreferences(), getMovieGenres(), getTvGenres()]).catch((e: unknown) => {
    console.warn("preferences unavailable", e);
    return null;
  });
  // The only place to edit these, so it says so rather than vanishing.
  if (!data) {
    const t = await getTranslations("account.preferences");
    return <p className="text-sm text-muted">{t("loadFailed")}</p>;
  }
  const [initial, movieGenres, tvGenres] = data;
  return <PreferencesForm initial={initial} movieGenres={movieGenres} tvGenres={tvGenres} welcome={welcome} />;
}

/** The account page's "Preferences" section: sign-in landing, favourite genres, hide spoilers. */
function PreferencesSection() {
  // A Server Component no client file imports, so it may read a server-only section.
  const t = useTranslations("account.preferences");
  return (
    // The heading is outside the Suspense, so /profiles#preferences has its target before the form streams in.
    <SettingsCard description={t("description")} id="preferences" title={t("title")}>
      <Suspense fallback={null}>
        <PreferencesLoader />
      </Suspense>
    </SettingsCard>
  );
}

export default PreferencesSection;
