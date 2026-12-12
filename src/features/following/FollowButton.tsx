"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, toast } from "@heroui/react";
import { FaUserCheck, FaUserPlus } from "react-icons/fa6";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { isFollowing, setFollow } from "@/lib/actions/follows";
import { MAX_FOLLOWS, type FollowedPerson } from "@/lib/follows";

type FollowButtonProps = FollowedPerson & {
  /** The caller already knows (the /following list passes true), so the button makes no read. */
  initialFollowing?: boolean;
  /** Off in the /following list, where a refresh would drop a just-unfollowed row (no undo). */
  refreshOnSave?: boolean;
};

/**
 * Follow / Following. Renders nothing signed out or until its state has loaded. The accessible name
 * names the action and contains the visible text; no aria-pressed. An attribute cannot hold <bdi>, so
 * the Arabic messages isolate {name} with U+2068/U+2069 instead. While a write is pending, HeroUI's
 * isPending makes it aria-disabled (still focusable) and ignores presses.
 */
export default function FollowButton({ initialFollowing, refreshOnSave = true, ...person }: FollowButtonProps) {
  const { personId, name } = person;
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const t = useTranslations("people.client.follow");
  const key = ["personFollow", user?.id, personId];

  const { data: following } = useQuery({
    queryKey: key,
    queryFn: () => isFollowing(personId),
    enabled: !!user,
    // Only this control changes it; the global 10 s would refetch every button of the list on focus.
    staleTime: Infinity,
    initialData: initialFollowing,
  });

  const { mutate, isPending } = useMutation({
    mutationFn: (follow: boolean) => setFollow({ ...person, follow }),
    onMutate: async (follow) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<boolean>(key);
      queryClient.setQueryData(key, follow);
      return { previous };
    },
    onError: (_e, _follow, ctx) => {
      queryClient.setQueryData(key, ctx?.previous);
      saveFailedToast();
    },
    onSuccess: (result, _follow, ctx) => {
      if ("error" in result) {
        queryClient.setQueryData(key, ctx?.previous);
        if (result.error === "unauthenticated") void queryClient.invalidateQueries({ queryKey: ["user"] });
        else toast.danger(t("limit", { max: MAX_FOLLOWS }));
        return;
      }
      queryClient.setQueryData(key, result.following);
      if (refreshOnSave) router.refresh(); // so Back to /following is not stale
    },
  });

  if (!user || following === undefined) return null;

  return (
    <Button
      size="sm"
      variant={following ? "outline" : "primary"}
      aria-label={following ? t("unfollowName", { name }) : t("followName", { name })}
      isPending={isPending}
      onPress={() => mutate(!following)}
      className="min-w-28"
    >
      {following ? <FaUserCheck className="text-accent" /> : <FaUserPlus />}
      {following ? t("following") : t("follow")}
    </Button>
  );
}
