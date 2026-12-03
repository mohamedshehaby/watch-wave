"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FaBookmark, FaCircleCheck, FaRegBookmark, FaRegCircleCheck } from "react-icons/fa6";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getWatchStatus, setWatchStatus } from "@/lib/actions/watchStatus";
import type { LibraryMedia, WatchStateValue } from "@/lib/types";

const BUTTON =
  "flex size-11 items-center justify-center rounded-full bg-black/50 text-xl text-white transition hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-70";

export default function StatusControls({ mediaType, tmdbId, title, posterPath }: LibraryMedia) {
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const queryKey = ["watchStatus", mediaType, tmdbId];

  const { data: status } = useQuery({
    queryKey,
    queryFn: () => getWatchStatus(mediaType, tmdbId),
    enabled: Boolean(user),
  });

  const { mutate, isPending } = useMutation<
    Awaited<ReturnType<typeof setWatchStatus>>,
    Error,
    WatchStateValue | null,
    { previous: WatchStateValue | null }
  >({
    mutationFn: (next) => setWatchStatus({ mediaType, tmdbId, title, posterPath, status: next }),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<WatchStateValue | null>(queryKey) ?? null;
      queryClient.setQueryData(queryKey, next);
      return { previous };
    },
    onError: (_e, _next, context) => {
      if (context) queryClient.setQueryData(queryKey, context.previous);
    },
    onSuccess: (result, _next, context) => {
      if ("error" in result) {
        queryClient.setQueryData(queryKey, context?.previous ?? null);
        queryClient.invalidateQueries({ queryKey: ["user"] });
        return;
      }
      queryClient.setQueryData(queryKey, result.status);
    },
  });

  if (!user || status === undefined) return null;

  const toggle = (value: WatchStateValue) => mutate(status === value ? null : value);
  const onList = status === "watchlist";
  const watched = status === "watched";

  return (
    <>
      <button
        type="button"
        aria-pressed={onList}
        aria-label={onList ? "Remove from watchlist" : "Add to watchlist"}
        disabled={isPending}
        onClick={() => toggle("watchlist")}
        className={BUTTON}
      >
        {onList ? <FaBookmark className="text-accent" /> : <FaRegBookmark />}
      </button>
      <button
        type="button"
        aria-pressed={watched}
        aria-label={watched ? "Mark as unwatched" : "Mark as watched"}
        disabled={isPending}
        onClick={() => toggle("watched")}
        className={BUTTON}
      >
        {watched ? <FaCircleCheck className="text-accent" /> : <FaRegCircleCheck />}
      </button>
    </>
  );
}
