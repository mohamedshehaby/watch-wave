import React, { Suspense } from "react";
import { headers } from "next/headers";
import { useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import WhereToWatchClear from "@/features/profiles/WhereToWatchClear";
import WhereToWatchForm from "@/features/profiles/WhereToWatchForm";
import { getProviderCatalogue, getProviderRegions } from "@/lib/tmdb/providers";
import { regionName } from "@/lib/whereToWatch";

type SavedPrefs = { watchRegion: string | null; watchProviderIds: number[] };

/** TMDB's countries and the initial country's services, both through the 24h cache. */
async function loadSettings(user: SavedPrefs) {
  const [codes, locale] = await Promise.all([getProviderRegions(), getLocale()]);
  // Vercel's guess at the request's country pre-fills the form only: nothing is stored until Save.
  const guess = user.watchRegion ? null : ((await headers()).get("x-vercel-ip-country")?.toUpperCase() ?? null);
  const suggestion = guess && codes.includes(guess) ? guess : null;
  const initialRegion = user.watchRegion ?? suggestion;
  const catalogue = initialRegion ? await getProviderCatalogue(initialRegion) : [];
  return {
    // Named here, not in the browser, whose ICU data may name a country differently (React #418).
    regions: codes.map((code) => ({ code, name: regionName(code, locale) })).sort((a, b) => a.name.localeCompare(b.name, locale)),
    initialRegion,
    suggested: suggestion !== null,
    savedIds: user.watchProviderIds,
    initialCatalogue: catalogue.map(({ id, name, logoPath }) => ({ id, name, logoPath })),
  };
}

export async function WhereToWatchLoader({ user }: { user: SavedPrefs }) {
  const data = await loadSettings(user).catch((e: unknown) => {
    console.warn("where-to-watch settings unavailable", e);
    return null;
  });
  // The only place to edit these, so it says so rather than vanishing. Clear needs no TMDB, so it stays.
  if (!data) {
    const t = await getTranslations("account.whereToWatch");
    return (
      <div className="flex max-w-xl flex-col gap-3">
        <p className="text-sm text-white/60">{t("loadFailed")}</p>
        {user.watchRegion && (
          <>
            <p className="text-sm text-white/60">
              {t("saved", { region: user.watchRegion, count: user.watchProviderIds.length })}
            </p>
            <div>
              <WhereToWatchClear />
            </div>
          </>
        )}
      </div>
    );
  }
  return <WhereToWatchForm {...data} />;
}

/** The account page's "Where you watch" section: one country and the services the user pays for or uses free. */
function WhereToWatchSettings({ user }: { user: SavedPrefs }) {
  // A Server Component no client file imports, so it may read a server-only section.
  const t = useTranslations("account.whereToWatch");
  return (
    <section aria-labelledby="where-to-watch" className="flex flex-col gap-4">
      {/* Outside the Suspense, so /profiles#where-to-watch has its target before the form streams in. */}
      <h2 className="scroll-mt-28 text-xl font-semibold" id="where-to-watch">
        {t("title")}
      </h2>
      <Suspense fallback={null}>
        <WhereToWatchLoader user={user} />
      </Suspense>
    </section>
  );
}

export default WhereToWatchSettings;
