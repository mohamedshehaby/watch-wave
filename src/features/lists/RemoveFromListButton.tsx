"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { setListMembership } from "@/lib/actions/customLists";
import type { LibraryMedia } from "@/lib/types";

export default function RemoveFromListButton({ listId, media }: { listId: string; media: LibraryMedia }) {
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const t = useTranslations("lists.client.remove");
  const { mutate, isPending } = useMutation({
    mutationFn: () => setListMembership({ ...media, listId, member: false }),
    onError: () => saveFailedToast(),
    // Any answer (removed, list gone, signed out) is settled by re-rendering the server page.
    onSuccess: () => router.refresh(),
  });

  return (
    <button
      type="button"
      aria-label={t("label", { title: media.title })}
      aria-disabled={isPending || undefined}
      onClick={() => {
        if (!isPending) mutate();
      }}
      className="self-start rounded-full bg-white/10 px-3 py-1 text-sm text-white transition hover:bg-white/20 aria-disabled:cursor-not-allowed aria-disabled:opacity-70"
    >
      {t("action")}
    </button>
  );
}
