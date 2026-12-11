"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useMutation } from "@tanstack/react-query";
import { AlertDialog, Button, FieldError, Input, Label, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { deleteList, renameList } from "@/lib/actions/customLists";
import { LIST_NAME_MAX } from "@/lib/customLists";

export default function ListHeaderActions({ listId, name }: { listId: string; name: string }) {
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const rename = useMutation({
    mutationFn: (value: string) => renameList({ listId, name: value }),
    onError: () => saveFailedToast(),
    onSuccess: (result) => {
      if ("error" in result && result.error === "duplicate") {
        setError("You already have a list with that name.");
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
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = draft.trim();
          if (value && value !== name && !rename.isPending) rename.mutate(value);
        }}
      >
        <TextField
          className="w-64 max-w-full"
          isInvalid={error !== null}
          maxLength={LIST_NAME_MAX}
          onChange={(v) => {
            setDraft(v);
            setError(null);
          }}
          value={draft}
        >
          <Label>List name</Label>
          <Input />
          <FieldError>{error}</FieldError>
        </TextField>
        <Button isPending={rename.isPending} type="submit" variant="secondary">
          Rename
        </Button>
      </form>
      <Button onPress={() => setConfirming(true)} variant="danger">
        Delete list
      </Button>

      <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>{`Delete "${name}"?`}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>The list goes away; the titles stay in your library. This cannot be undone.</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setConfirming(false)} variant="tertiary">
                Cancel
              </Button>
              <Button isPending={remove.isPending} onPress={() => remove.mutate()} variant="danger">
                Delete
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
