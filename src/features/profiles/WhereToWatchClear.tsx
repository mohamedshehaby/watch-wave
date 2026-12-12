"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, toast } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { setWatchPrefs } from "@/lib/actions/watchPrefs";

/** Clear without TMDB: the account page's fallback when the country and service lists cannot load. */
function WhereToWatchClear() {
  const router = useRouter();
  const t = useTranslations("account.client.whereToWatch");
  const saveFailedToast = useSaveFailedToast();
  const queryClient = useQueryClient();
  const clear = useMutation({
    mutationFn: () => setWatchPrefs({ region: null, providerIds: [] }),
    onSuccess: (result) => {
      // Signed out meanwhile: the server view redirects to /auth.
      if ("error" in result) {
        if (result.error === "unauthenticated") router.refresh();
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      router.refresh();
      toast.success(t("cleared"));
    },
    onError: () => saveFailedToast(),
  });
  return (
    <Button isDisabled={clear.isPending} onPress={() => clear.mutate()} variant="tertiary">
      {t("clear")}
    </Button>
  );
}

export default WhereToWatchClear;
