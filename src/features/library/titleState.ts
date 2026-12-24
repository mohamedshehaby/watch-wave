import type { QueryClient } from "@tanstack/react-query";
import { getTitleState, type TitleState } from "@/lib/actions/titleState";
import type { MediaType } from "@/lib/types";

/**
 * The one read behind a detail page's own controls (StatusControls, RatingControl, AddToListControl,
 * DetailFavoriteButton, TitleNote). Each control keeps its own query, key and optimistic logic; its
 * `queryFn` calls this and takes its part, so the controls that ask while a request is in flight (all of
 * them, on arrival) share it: one server action instead of five. Null signed out.
 *
 * Nothing is kept once it has answered (`staleTime: 0`, `gcTime: 0`): a control that reads again later
 * (after an invalidation, or coming back to the page) gets a fresh answer. The answer is never pushed
 * into the other controls' caches, where it could land on top of a write one of them has just made.
 */
export function loadTitleState(
  queryClient: QueryClient,
  mediaType: MediaType,
  tmdbId: number,
  userId: string,
): Promise<TitleState | null> {
  return queryClient.fetchQuery({
    queryKey: ["titleState", userId, mediaType, tmdbId],
    queryFn: () => getTitleState(mediaType, tmdbId, userId),
    staleTime: 0,
    gcTime: 0,
  });
}
