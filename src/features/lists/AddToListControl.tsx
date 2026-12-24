"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Checkbox, Popover, toast } from "@heroui/react";
import { MdPlaylistAdd, MdPlaylistAddCheck } from "react-icons/md";
import { paths } from "@/app/paths";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import NewListForm from "@/features/lists/NewListForm";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { loadTitleState } from "@/features/library/titleState";
import { setListMembership } from "@/lib/actions/customLists";
import { MAX_LIST_ITEMS, type ListForTitle } from "@/lib/customListLimits";
import type { LibraryMedia } from "@/lib/types";

// Same shape as RatingControl's trigger (HeroUI's button.css shrinks svgs, hence [&_svg]:size-5).
const TRIGGER_CLASSES =
  "flex h-11 min-w-11 items-center justify-center rounded-full bg-black/50 px-3 text-xl text-white [&_svg]:size-5 transition hover:bg-black/70";

type Toggle = { listId: string; member: boolean };

export default function AddToListControl(media: LibraryMedia) {
  const { mediaType, tmdbId } = media;
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const t = useTranslations("lists.client.control");
  const [isOpen, setIsOpen] = useState(false);
  const key = ["listsForTitle", user?.id, mediaType, tmdbId];

  const { data: lists } = useQuery({
    queryKey: key,
    queryFn: async () => (await loadTitleState(queryClient, mediaType, tmdbId, user?.id ?? ""))?.lists ?? [],
    enabled: !!user,
    refetchOnWindowFocus: true, // see StatusControls
  });

  const { mutate, isPending } = useMutation({
    mutationFn: ({ listId, member }: Toggle) => setListMembership({ ...media, listId, member }),
    onMutate: async ({ listId, member }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ListForTitle[]>(key);
      queryClient.setQueryData<ListForTitle[]>(key, (old) =>
        old?.map((l) =>
          l.id === listId && l.hasTitle !== member
            ? { ...l, hasTitle: member, itemCount: l.itemCount + (member ? 1 : -1) }
            : l,
        ),
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      queryClient.setQueryData(key, ctx?.previous);
      saveFailedToast();
    },
    onSuccess: (result, _v, ctx) => {
      if (!("error" in result)) {
        router.refresh();
        return;
      }
      queryClient.setQueryData(key, ctx?.previous);
      if (result.error === "unauthenticated") void queryClient.invalidateQueries({ queryKey: ["user"] });
      else if (result.error === "notFound") void queryClient.invalidateQueries({ queryKey: key });
      else toast.danger(t("full", { max: String(MAX_LIST_ITEMS) }));
    },
  });

  if (!user || lists === undefined) return null;
  const inCount = lists.filter((l) => l.hasTitle).length;

  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button
        aria-label={inCount ? t("inLists", { count: inCount }) : t("add")}
        className={TRIGGER_CLASSES}
      >
        {inCount ? <MdPlaylistAddCheck className="text-accent" /> : <MdPlaylistAdd />}
      </Button>
      <Popover.Content placement="bottom">
        <Popover.Dialog aria-label={t("dialogLabel")} className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3">
          {lists.length === 0 ? (
            <p className="text-sm text-muted">{t("empty")}</p>
          ) : (
            <div className="flex max-h-64 flex-col gap-2 overflow-y-auto">
              {lists.map((l) => (
                <Checkbox
                  key={l.id}
                  isSelected={l.hasTitle}
                  // Read-only, not disabled, while a write is pending: keeps focus and still announces the state.
                  isReadOnly={isPending}
                  onChange={(member) => {
                    if (!isPending) mutate({ listId: l.id, member });
                  }}
                >
                  <Checkbox.Content className="w-full">
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <span dir="auto" className="min-w-0 flex-1 truncate">
                      {l.name}
                    </span>
                    <span aria-hidden="true" className="text-sm text-muted">
                      {l.itemCount}
                    </span>
                  </Checkbox.Content>
                </Checkbox>
              ))}
            </div>
          )}
          <NewListForm
            add={media}
            onCreated={(list) =>
              queryClient.setQueryData<ListForTitle[]>(key, (old = []) => [
                ...old,
                { ...list, itemCount: 1, hasTitle: true },
              ])
            }
          />
          <Link className="text-sm text-muted underline-offset-4 hover:underline" href={paths.lists()} onClick={() => setIsOpen(false)}>
            {t("manage")}
          </Link>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
