"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FaBookmark, FaCircleCheck, FaRegBookmark, FaRegCircleCheck } from "react-icons/fa6";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { loadTitleState } from "@/features/library/titleState";
import { setWatchStatus } from "@/lib/actions/watchStatus";
import { seenKey, seenQueryKey, withSeen, type SeenMap } from "@/lib/seenKeys";
import type { LibraryMedia, WatchStateValue } from "@/lib/types";

const BUTTON =
  "flex size-11 items-center justify-center rounded-full bg-black/50 text-xl text-white transition hover:bg-black/70 aria-disabled:cursor-not-allowed aria-disabled:opacity-70";

export default function StatusControls({
  mediaType,
  tmdbId,
  title,
  posterPath,
  initialStatus,
}: LibraryMedia & {
  /** The caller already knows (/pick shows Watchlist titles), so the controls render without a read. */
  initialStatus?: WatchStateValue;
}) {
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const t = useTranslations("library.client.status");
  const queryKey = ["watchStatus", mediaType, tmdbId];

  const { data: status } = useQuery({
    queryKey,
    queryFn: async () => (await loadTitleState(queryClient, mediaType, tmdbId, user?.id ?? ""))?.status ?? null,
    enabled: Boolean(user),
    // Read again on coming back to the tab (off by default): what the control shows is what its next write is based on.
    refetchOnWindowFocus: true,
    initialData: initialStatus,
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
      saveFailedToast();
    },
    onSuccess: (result, _next, context) => {
      if ("error" in result) {
        queryClient.setQueryData(queryKey, context?.previous ?? null);
        queryClient.invalidateQueries({ queryKey: ["user"] });
        return;
      }
      queryClient.setQueryData(queryKey, result.status);
      // The browse cards' marks: patched in place (only if already loaded), so Back shows the new one.
      if (user) {
        const seenKeys = seenQueryKey(user.id);
        queryClient.setQueryData<SeenMap>(seenKeys, (old) =>
          old ? withSeen(old, seenKey(mediaType, tmdbId), result.status) : old,
        );
        // A read that started before this write may answer with the old state: drop it and read again.
        // (Cancel first: a first read, with no data yet, is otherwise joined rather than restarted.)
        // The patch above survives the cancel: a manual setQueryData becomes the state a cancel reverts to.
        if (queryClient.isFetching({ queryKey: seenKeys })) {
          void queryClient
            .cancelQueries({ queryKey: seenKeys })
            .then(() => queryClient.invalidateQueries({ queryKey: seenKeys }));
        }
      }
      router.refresh(); // drops router-cached /watchlist, /favorites, home rows so Back is not stale
    },
  });

  if (!user || status === undefined) return null;

  const toggle = (value: WatchStateValue) => {
    if (isPending) return;
    mutate(status === value ? null : value);
  };
  const onList = status === "watchlist";
  const watched = status === "watched";

  return (
    <>
      <button
        type="button"
        aria-label={onList ? t("removeFromWatchlist") : t("addToWatchlist")}
        aria-disabled={isPending || undefined}
        onClick={() => toggle("watchlist")}
        className={BUTTON}
      >
        {onList ? <FaBookmark className="text-accent" /> : <FaRegBookmark />}
      </button>
      <button
        type="button"
        aria-label={watched ? t("markUnwatched") : t("markWatched")}
        aria-disabled={isPending || undefined}
        onClick={() => toggle("watched")}
        className={BUTTON}
      >
        {watched ? <FaCircleCheck className="text-accent" /> : <FaRegCircleCheck />}
      </button>
    </>
  );
}
