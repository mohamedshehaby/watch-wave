"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertDialog, Button, Description, FieldError, TextArea, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import Heading from "@/components/Heading";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { isEdited, setNoteDraft, useNoteDraft } from "@/features/notes/noteDrafts";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { loadTitleState } from "@/features/library/titleState";
import { setNote } from "@/lib/actions/notes";
import { NOTE_MAX, cleanNote } from "@/lib/notes";
import type { LibraryMedia } from "@/lib/types";

/**
 * "Your note" on a detail page. Renders nothing signed out or until the note has loaded. Not optimistic:
 * the editor, with everything typed in it, stays open until the server confirms the save, and is still open
 * when the user comes back to the page (noteDrafts).
 */
export default function TitleNote(media: LibraryMedia) {
  const { mediaType, tmdbId } = media;
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const router = useRouter();
  const saveFailedToast = useSaveFailedToast();
  const t = useTranslations("notes.client");
  // Who this section belongs to. Kept when the session lookup later says signed out (another control may
  // refetch it), so an open editor stays; a different user gets their own note and their own draft.
  const [lastUserId, setLastUserId] = useState("");
  if (user && user.id !== lastUserId) setLastUserId(user.id);
  const userId = user?.id ?? lastUserId;
  const key = ["titleNote", userId, mediaType, tmdbId];
  const draftKey = `${userId}:${mediaType}:${tmdbId}`;
  const draft = useNoteDraft(draftKey);
  const close = () => setNoteDraft(draftKey, null);
  // Focus follows the user into the editor and back to its button, but a draft restored on arrival takes none.
  const [moveFocus, setMoveFocus] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const { data: note } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const note = (await loadTitleState(queryClient, mediaType, tmdbId, userId))?.note;
      // Signed out, or signed in as someone else: a failed refetch keeps the note already shown.
      if (!note || "error" in note) throw new Error("unauthenticated");
      return note.body;
    },
    enabled: !!user,
    // Read again on coming back to the tab, so "Edit note" never opens a note another tab or device has since
    // replaced. An editor that is already open keeps its draft: the draft lives in noteDrafts, not in this query.
    refetchOnWindowFocus: true,
  });

  // Not useMutation's own isPending: coming back during a save must find the editor still locked.
  const isPending = useIsMutating({ mutationKey: key }) > 0;
  const { mutate } = useMutation({
    mutationKey: key,
    mutationFn: (body: string) => setNote({ ...media, body, expectedUserId: userId }),
    onMutate: () => setSignedOut(false),
    onError: () => saveFailedToast(),
    onSuccess: async (result) => {
      if ("error" in result) {
        // Not the usual ["user"] refetch: the section could disappear. The toast is for a user who has left.
        saveFailedToast();
        if (result.error === "unauthenticated") setSignedOut(true);
        return;
      }
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, result.body);
      close();
      router.refresh(); // so Back to /notes is not stale
    },
  });

  if (!draft && (!user || note === undefined)) return null;

  if (!draft) {
    return (
      <section className="flex flex-col items-start gap-3">
        <Heading as="h2">{t("note.heading")}</Heading>
        {note && (
          <p className="max-w-prose whitespace-pre-wrap text-ink/80 wrap-anywhere" dir="auto">
            {note}
          </p>
        )}
        <Button
          aria-label={note ? t("note.editLabel") : undefined}
          autoFocus={moveFocus}
          onPress={() => {
            setNoteDraft(draftKey, { opened: note ?? "", text: note ?? "" });
            setMoveFocus(true);
            setSignedOut(false);
          }}
          size="sm"
          variant="secondary"
        >
          {note ? t("note.edit") : t("note.add")}
        </Button>
      </section>
    );
  }

  const body = cleanNote(draft.text);
  const tooLong = body.length > NOTE_MAX;

  return (
    <section className="flex flex-col gap-3">
      <Heading as="h2">{t("note.heading")}</Heading>
      <form
        className="flex max-w-prose flex-col gap-3"
        onFocus={() => setMoveFocus(true)}
        onSubmit={(e) => {
          e.preventDefault();
          if (isPending || tooLong) return;
          if (isEdited(draft)) mutate(body);
          else close();
        }}
      >
        {/* No maxLength: it would silently cut a long paste. */}
        <TextField
          aria-label={t("editor.label")}
          autoFocus={moveFocus}
          fullWidth
          isInvalid={tooLong}
          isReadOnly={isPending}
          onChange={(text) => setNoteDraft(draftKey, { ...draft, text })}
          validationBehavior="aria"
          value={draft.text}
        >
          <TextArea className="resize-y" dir="auto" rows={5} />
          {/* Strings, not numbers: ICU would group 2000 as "2,000". */}
          <Description>{t("editor.counter", { count: String(body.length), max: String(NOTE_MAX) })}</Description>
          <FieldError>{t("editor.tooLong", { max: String(NOTE_MAX) })}</FieldError>
        </TextField>
        {signedOut && (
          <p className="text-sm text-danger" role="alert">
            {t.rich("editor.signedOut", {
              link: (chunks) => (
                <Link className="underline" href={paths.auth()} rel="noreferrer" target="_blank">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button isPending={isPending} size="sm" type="submit">
            {t("editor.save")}
          </Button>
          <Button isPending={isPending} onPress={close} size="sm" variant="tertiary">
            {t("editor.cancel")}
          </Button>
          {note && (
            <Button
              className="ms-auto"
              isPending={isPending}
              onPress={() => setConfirming(true)}
              size="sm"
              variant="danger-soft"
            >
              {t("editor.delete")}
            </Button>
          )}
        </div>
      </form>

      <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>{t("confirm.heading")}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t("confirm.body")}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setConfirming(false)} variant="tertiary">
                {t("confirm.keep")}
              </Button>
              <Button
                onPress={() => {
                  setConfirming(false);
                  mutate("");
                }}
                variant="danger"
              >
                {t("confirm.delete")}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </section>
  );
}
