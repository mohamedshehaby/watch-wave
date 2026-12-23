import React from "react";
import PersonalWhereToWatch from "@/features/common/PersonalWhereToWatch";
import WatchProviders from "@/features/common/WatchProviders";
import { getWhereToWatch } from "@/lib/tmdb/providers";
import type { MediaType } from "@/lib/types";

/**
 * The detail pages' "Where to watch". The server renders only the signed-out section (United States), so
 * the page reads no session and can be cached for everyone; a signed-in visitor's country and services
 * replace it in the browser (`PersonalWhereToWatch`).
 */
async function WhereToWatchSection({ mediaType, tmdbId }: { mediaType: MediaType; tmdbId: number }) {
  const result = await getWhereToWatch(mediaType, tmdbId, null).catch((e: unknown) => {
    console.warn(`watch providers unavailable for ${mediaType} ${tmdbId}`, e);
    return null;
  });
  // An optional section: a failed lookup renders nothing, never a false "no information".
  return (
    <PersonalWhereToWatch mediaType={mediaType} tmdbId={tmdbId}>
      {result && <WatchProviders providers={result.providers} />}
    </PersonalWhereToWatch>
  );
}

export default WhereToWatchSection;
