"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { AlertDialog, Button, FieldError, Input, Label, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { deleteList, renameList } from "@/lib/actions/customLists";
import { LIST_NAME_MAX } from "@/lib/customListLimits";

export default function ListHeaderActions({ listId, name }: { listId: string; name: string }) {
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const [draft, setDraft] = useState(name);
  const [duplicate, setDuplicate] = useState(false);
  const t = useTranslations("lists.client.header");
  const [confirming, setConfirming] = useState(false);

  const rename = useMutation({
    mutationFn: (value: string) => renameList({ listId, name: value }),
    onError: () => saveFailedToast(),
    onSuccess: (result) => {
      if ("error" in result && result.error === "duplicate") {
        setDuplicate(true);
        return;
      }
      // Renamed, or the list/session is gone: the server page re-renders (or 404s / redirects).
      router.refresh();
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteList({ listId }),
    onError: () => saveFailedToast(),
    onSuccess: (result) => {
      if ("ok" in result) router.push(paths.lists());
      else router.refresh();
    },
  });

  return (
    <div className="flex flex-wrap items-end gap-3">
      <form
        className="flex min-w-0 items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = draft.trim();
          if (value && value !== name && !rename.isPending) rename.mutate(value);
        }}
      >
        <TextField
          className="w-64 min-w-0 max-w-full"
          isInvalid={duplicate}
          maxLength={LIST_NAME_MAX}
          onChange={(v) => {
            setDraft(v);
            setDuplicate(false);
          }}
          value={draft}
        >
          <Label>{t("nameLabel")}</Label>
          <Input dir="auto" />
          <FieldError>{duplicate && t("duplicate")}</FieldError>
        </TextField>
        <Button isPending={rename.isPending} type="submit" variant="secondary">
          {t("rename")}
        </Button>
      </form>
      <Button onPress={() => setConfirming(true)} variant="danger">
        {t("deleteList")}
      </Button>

      <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>
                {t.rich("confirmHeading", { name, bdi: (chunks) => <bdi>{chunks}</bdi> })}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t("confirmBody")}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setConfirming(false)} variant="tertiary">
                {t("cancel")}
              </Button>
              <Button isPending={remove.isPending} onPress={() => remove.mutate()} variant="danger">
                {t("delete")}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
