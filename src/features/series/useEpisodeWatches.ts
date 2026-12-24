"use client";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  getWatchedEpisodes,
  setEpisodeWatched,
  setSeasonWatched,
} from "@/lib/actions/episodes";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { episodeKey } from "./episodeKey";

// Per show, shared by every hook instance: a confirmed write happened and the router cache is not refreshed yet.
const unrefreshed = new Set<number>();

type Watched = { seasonNumber: number; episodeNumber: number }[];
const SEASON_CHUNK = 500; // setSeasonWatched's zod cap
type Edit = { seasonNumber: number; episodeNumbers: number[]; watched: boolean };

export function useEpisodeWatches(showId: number) {
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const queryKey = ["episode-watches", user?.id, showId];

  const { data } = useQuery({
    queryKey,
    queryFn: () => getWatchedEpisodes(showId),
    enabled: Boolean(user),
  });

  // Snapshot rollback: a concurrent click's state is healed by the onSettled refetch.
  const options = <V extends Edit>(
    run: (v: V) => Promise<object>,
  ) => ({
    mutationKey: ["episode-watches", showId],
    mutationFn: run,
    onMutate: async (v: V) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<Watched>(queryKey);
      const touched = new Set(v.episodeNumbers.map((n) => episodeKey(v.seasonNumber, n)));
      const kept = (previous ?? []).filter(
        (w) => !touched.has(episodeKey(w.seasonNumber, w.episodeNumber)),
      );
      queryClient.setQueryData<Watched>(
        queryKey,
        v.watched
          ? [...kept, ...v.episodeNumbers.map((episodeNumber) => ({ seasonNumber: v.seasonNumber, episodeNumber }))]
          : kept,
      );
      return { previous };
    },
    onSuccess: (result: object, _v: V, context: { previous?: Watched }) => {
      if ("error" in result) {
        queryClient.setQueryData(queryKey, context.previous);
        void queryClient.invalidateQueries({ queryKey: ["user"] });
      }
    },
    onError: (_e: unknown, _v: V, context?: { previous?: Watched }) => {
      queryClient.setQueryData(queryKey, context?.previous);
      saveFailedToast();
    },
    // Only the last settling edit refetches: an earlier refetch would return a server snapshot without
    // the still-pending edits and bounce them off the screen. isMutating still counts this one.
    onSettled: (result?: object, error?: unknown) => {
      if (!error && result && !("error" in result)) unrefreshed.add(showId);
      if (queryClient.isMutating({ mutationKey: ["episode-watches", showId] }) > 1) return;
      if (unrefreshed.delete(showId)) router.refresh();
      // Not returned: a settled edit must not stay pending, or a new edit's cancelQueries could swallow this refetch.
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const episode = useMutation(
    options((v: Edit & { episodeNumber: number }) =>
      setEpisodeWatched({ showId, seasonNumber: v.seasonNumber, episodeNumber: v.episodeNumber, watched: v.watched }),
    ),
  );
  const season = useMutation(
    // The action takes at most SEASON_CHUNK numbers a call; a soap's season can list over a thousand.
    options(async (v: Edit) => {
      const send = (from: number) =>
        setSeasonWatched({ showId, ...v, episodeNumbers: v.episodeNumbers.slice(from, from + SEASON_CHUNK) });
      let result = await send(0);
      try {
        for (let from = SEASON_CHUNK; from < v.episodeNumbers.length && !("error" in result); from += SEASON_CHUNK) {
          result = await send(from);
        }
      } finally {
        // A later chunk failing leaves the earlier ones written: the router cache is stale either way.
        if (!("error" in result)) unrefreshed.add(showId);
      }
      return result;
    }),
  );

  const watched = new Set((data ?? []).map((w) => episodeKey(w.seasonNumber, w.episodeNumber)));
  return {
    ready: Boolean(user) && data !== undefined,
    watched: watched as ReadonlySet<string>,
    isPending: episode.isPending || season.isPending,
    setEpisode: (seasonNumber: number, episodeNumber: number, w: boolean) =>
      episode.mutate({ seasonNumber, episodeNumber, episodeNumbers: [episodeNumber], watched: w }),
    setSeason: (seasonNumber: number, episodeNumbers: number[], w: boolean) =>
      season.mutate({ seasonNumber, episodeNumbers, watched: w }),
  };
}
