"use client";
import React from "react";
import { useLocale } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import WatchProviders from "@/features/common/WatchProviders";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getPersonalWhereToWatch } from "@/lib/actions/watchPrefs";
import type { MediaType } from "@/lib/types";

/**
 * Shows `children` (the signed-out section the server rendered) to everyone, then, for a signed-in visitor,
 * the same section for their country and services once it has loaded. Signed out there is no request; a
 * failed one keeps the signed-out section.
 */
function PersonalWhereToWatch({
  mediaType, tmdbId, children,
}: {
  mediaType: MediaType;
  tmdbId: number;
  children: React.ReactNode;
}) {
  const { user } = useCurrentUser();
  const locale = useLocale();
  const { data } = useQuery({
    // The saved country and services are part of the key, so a change on the account page is read again.
    queryKey: ["whereToWatch", user?.id, mediaType, tmdbId, locale, user?.watchRegion, user?.watchProviderIds],
    queryFn: () => getPersonalWhereToWatch(mediaType, tmdbId, locale),
    enabled: Boolean(user),
  });
  // A disabled query still returns cached data, hence the `user` check.
  if (!user || !data) return children;
  const { providers, ...personal } = data;
  return <WatchProviders providers={providers} personal={personal} />;
}

export default PersonalWhereToWatch;
