"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Popover } from "@heroui/react";
import { FaRegStar, FaStar } from "react-icons/fa6";
import { useTranslations } from "next-intl";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import RatingStars from "@/features/ratings/RatingStars";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { loadTitleState } from "@/features/library/titleState";
import { setRating } from "@/lib/actions/ratings";
import type { LibraryMedia } from "@/lib/types";

const TRIGGER_CLASSES =
  "flex h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-black/50 px-3 text-xl text-white [&_svg]:size-5 transition hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-70";

export default function RatingControl(props: LibraryMedia) {
  const { mediaType, tmdbId, title, posterPath } = props;
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const router = useRouter();
  const t = useTranslations("details.client.rating");
  const saveFailedToast = useSaveFailedToast();
  const [isOpen, setIsOpen] = useState(false);
  const key = ["rating", user?.id, mediaType, tmdbId];

  const { data: rating } = useQuery({
    queryKey: key,
    queryFn: async () => (await loadTitleState(queryClient, mediaType, tmdbId, user?.id ?? ""))?.rating ?? null,
    enabled: !!user,
    refetchOnWindowFocus: true, // see StatusControls
  });

  const { mutate, isPending } = useMutation({
    mutationKey: ["rating"],
    mutationFn: (value: number | null) => setRating({ mediaType, tmdbId, title, posterPath, value }),
    onMutate: async (value) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<number | null>(key);
      queryClient.setQueryData(key, value);
      setIsOpen(false);
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      queryClient.setQueryData(key, ctx?.previous ?? null);
      saveFailedToast();
    },
    onSuccess: (result, _v, ctx) => {
      if ("error" in result) {
        queryClient.setQueryData(key, ctx?.previous ?? null);
        queryClient.invalidateQueries({ queryKey: ["user"] });
      } else {
        queryClient.setQueryData(key, result.value);
        router.refresh();
      }
    },
  });

  // undefined = never loaded; null = loaded and unrated. A failed refetch keeps cached data.
  if (!user || rating === undefined) return null;
  const value = rating ?? null;

  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button
        aria-label={value === null ? t("rate") : t("change", { value })}
        className={TRIGGER_CLASSES}
      >
        {value === null ? (
          <FaRegStar />
        ) : (
          <>
            <FaStar className="text-accent" />
            <span className="text-base font-medium">{value}</span>
          </>
        )}
      </Button>
      <Popover.Content placement="bottom">
        <Popover.Dialog aria-label={t("label")}>
          <RatingStars value={value} onSelect={(n) => (n === value ? setIsOpen(false) : mutate(n))} isDisabled={isPending} />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
