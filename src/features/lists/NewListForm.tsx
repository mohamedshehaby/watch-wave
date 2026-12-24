"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, FieldError, Input, Label, TextField } from "@heroui/react";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { createList } from "@/lib/actions/customLists";
import { LIST_NAME_MAX, MAX_LISTS } from "@/lib/customListLimits";
import type { LibraryMedia } from "@/lib/types";

type Props = {
  /** The title to put in the new list (the hero popover's "New list"). */
  add?: LibraryMedia;
  /** Defaults to refreshing the server page (the /lists index). */
  onCreated?: (list: { id: string; name: string }) => void;
  className?: string;
};

export default function NewListForm({ add, onCreated, className }: Props) {
  const [name, setName] = useState("");
  const [error, setError] = useState<"duplicate" | "limit" | null>(null);
  const t = useTranslations("lists.client.newList");
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const queryClient = useQueryClient();

  const { mutate, isPending } = useMutation({
    mutationFn: (value: string) => createList(add ? { name: value, add } : { name: value }),
    onError: () => saveFailedToast(),
    onSuccess: (result) => {
      if ("list" in result) {
        setName("");
        setError(null);
        if (onCreated) onCreated(result.list);
        else router.refresh();
        return;
      }
      if (result.error === "unauthenticated") {
        // Signed out meanwhile: hero controls disappear, server pages redirect to /auth.
        void queryClient.invalidateQueries({ queryKey: ["user"] });
        router.refresh();
        return;
      }
      setError(result.error);
    },
  });

  return (
    <form
      className={`flex items-end gap-2 ${className ?? ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        const value = name.trim();
        if (value && !isPending) mutate(value);
      }}
    >
      <TextField
        className="min-w-0 flex-1"
        isInvalid={error !== null}
        maxLength={LIST_NAME_MAX}
        name="name"
        onChange={(v) => {
          setName(v);
          setError(null);
        }}
        value={name}
      >
        <Label>{t("label")}</Label>
        <Input dir="auto" placeholder={t("placeholder")} />
        <FieldError>{error && t(`errors.${error}`, { max: String(MAX_LISTS) })}</FieldError>
      </TextField>
      <Button isPending={isPending} type="submit">
        {t("create")}
      </Button>
    </form>
  );
}
