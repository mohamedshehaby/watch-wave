import React, { Suspense } from "react";
import { headers } from "next/headers";
import WhereToWatchForm from "@/features/profiles/WhereToWatchForm";
import { getProviderCatalogue, getProviderRegions } from "@/lib/tmdb/providers";
import { regionName } from "@/lib/whereToWatch";

type SavedPrefs = { watchRegion: string | null; watchProviderIds: number[] };

/** TMDB's countries and the initial country's services, both through the 24h cache. */
async function loadSettings(user: SavedPrefs) {
  const codes = await getProviderRegions();
  // Vercel's guess at the request's country pre-fills the form only: nothing is stored until Save.
  const guess = user.watchRegion ? null : ((await headers()).get("x-vercel-ip-country")?.toUpperCase() ?? null);
  const suggestion = guess && codes.includes(guess) ? guess : null;
  const initialRegion = user.watchRegion ?? suggestion;
  const catalogue = initialRegion ? await getProviderCatalogue(initialRegion) : [];
  return {
    // Named here, not in the browser, whose ICU data may name a country differently (React #418).
    regions: codes.map((code) => ({ code, name: regionName(code) })).sort((a, b) => a.name.localeCompare(b.name)),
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
  // The only place to edit these, so it says so rather than vanishing.
  if (!data) return <p className="text-sm text-white/60">Couldn&apos;t load streaming services. Try again later.</p>;
  return <WhereToWatchForm {...data} />;
}

/** The account page's "Where you watch" section: one country and the services the user pays for or uses free. */
function WhereToWatchSettings({ user }: { user: SavedPrefs }) {
  return (
    <section aria-labelledby="where-to-watch" className="flex flex-col gap-4">
      {/* Outside the Suspense, so /profiles#where-to-watch has its target before the form streams in. */}
      <h2 className="scroll-mt-28 text-xl font-semibold" id="where-to-watch">
        Where you watch
      </h2>
      <Suspense fallback={null}>
        <WhereToWatchLoader user={user} />
      </Suspense>
    </section>
  );
}

export default WhereToWatchSettings;
