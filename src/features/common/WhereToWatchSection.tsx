import React from "react";
import { getLocale } from "next-intl/server";
import WatchProviders from "@/features/common/WatchProviders";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { PROVIDER_REGION, getWhereToWatch } from "@/lib/tmdb/providers";
import { prefsOf, regionName } from "@/lib/whereToWatch";
import type { MediaType } from "@/lib/types";

/**
 * The detail pages' "Where to watch", inside its own Suspense so the session and user read never delay the
 * shell. Signed out there is no query at all (no session cookie) and the section is exactly today's US one.
 */
async function WhereToWatchSection({ mediaType, id }: { mediaType: MediaType; id: string }) {
  const user = await getCurrentUser().catch((e: unknown) => {
    console.warn(`watch preferences unavailable for ${mediaType} ${id}`, e);
    return null;
  });
  const prefs = prefsOf(user);
  const result = await getWhereToWatch(mediaType, id, prefs).catch((e: unknown) => {
    console.warn(`watch providers unavailable for ${mediaType} ${id}`, e);
    return null;
  });
  // An optional section: a failed lookup renders nothing, never a false "no information".
  if (!result) return null;
  const { providers, yours } = result;
  const personal = user
    ? { country: regionName(prefs?.region ?? PROVIDER_REGION, await getLocale()), saved: prefs !== null, yours }
    : undefined;
  return <WatchProviders providers={providers} personal={personal} />;
}

export default WhereToWatchSection;
