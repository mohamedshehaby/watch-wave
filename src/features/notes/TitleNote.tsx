"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertDialog, Button, Description, FieldError, TextArea, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import Heading from "@/components/Heading";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { isEdited, rebaseNoteDraft, setNoteDraft, useNoteDraft } from "@/features/notes/noteDrafts";
import Biography from "@/features/people/Biography";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { loadTitleState } from "@/features/library/titleState";
import { setNote } from "@/lib/actions/notes";
import { NOTE_MAX, cleanNote, type StoredNote } from "@/lib/notes";
import type { LibraryMedia } from "@/lib/types";

/**
 * Why a save was refused. Appearing, it takes the focus from the editor's buttons: Save has just become
 * "Save mine anyway" under the user's finger, and Enter pressed again, or still held, must not choose it
 * before the other version has been seen. Focus anywhere else (the text, the rest of the page, a draft
 * restored on arrival) stays where it is.
 */
function Refusal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // A layout effect: done before the browser can hand the button its next key press.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && ref.current?.closest("form")?.contains(active)) ref.current.focus();
  }, []);
  return (
    <p className="text-sm text-danger" ref={ref} tabIndex={-1}>
      {children}
    </p>
  );
}

/**
 * "Your note" on a detail page. Renders nothing signed out or until the note has loaded. Not optimistic:
 * the editor, with everything typed in it, stays open until the server confirms the save, and is still open
 * when the user comes back to the page (noteDrafts). A save over a note changed in another tab or on another
 * device is refused by the server: the text stays, the other version is shown beside it and the user chooses.
 * A refused delete of a note nobody typed over has no text to keep: the editor moves on to the other version.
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
    queryFn: async (): Promise<StoredNote> => {
      const note = (await loadTitleState(queryClient, mediaType, tmdbId, userId))?.note;
      // Signed out, or signed in as someone else: a failed refetch keeps the note already shown.
      if (!note || "error" in note) throw new Error("unauthenticated");
      return note;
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
    // `version` is the draft's, the note the user was looking at when the editor opened. Never the query's:
    // a refetch moves that one on to a note the user has not seen, and the save would go straight over it.
    mutationFn: ({ body, version }: { body: string; version: string | null }) =>
      setNote({ ...media, body, expectedUserId: userId, expectedUpdatedAt: version }),
    onMutate: () => setSignedOut(false),
    onError: () => saveFailedToast(),
    onSuccess: async (result, { body }) => {
      if ("error" in result && result.error !== "conflict") {
        // Not the usual ["user"] refetch: the section could disappear. The toast is for a user who has left.
        saveFailedToast();
        if (result.error === "unauthenticated") setSignedOut(true);
        return;
      }
      const stored: StoredNote = { body: result.body, updatedAt: result.updatedAt };
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, stored);
      // Refused: the note changed elsewhere after the editor opened. Unless what is stored is the very text
      // sent (an earlier try whose answer was lost, a delete of a note already deleted): that is saved.
      if ("error" in result && (stored.body ?? "") !== body) {
        rebaseNoteDraft(draftKey, stored, body);
        // On screen, the editor says so itself, politely; the toast (an alert) is for a user who has left the
        // page. Asked of the query, whose one observer is this title's section, not of this component: these
        // callbacks belong to the section that sent the save, and the user may have left and come back since.
        if (!queryClient.getQueryCache().find({ queryKey: key })?.getObserversCount()) saveFailedToast();
        return;
      }
      close();
      router.refresh(); // so Back to /notes is not stale
    },
  });

  if (!draft && (!user || note === undefined)) return null;

  const storedText = note?.body ?? "";

  if (!draft) {
    return (
      <section className="flex flex-col items-start gap-3">
        <Heading as="h2">{t("note.heading")}</Heading>
        {storedText && (
          <p className="max-w-prose whitespace-pre-wrap text-ink/80 wrap-anywhere" dir="auto">
            {storedText}
          </p>
        )}
        <Button
          aria-label={storedText ? t("note.editLabel") : undefined}
          autoFocus={moveFocus}
          onPress={() => {
            setNoteDraft(draftKey, { opened: storedText, version: note?.updatedAt ?? null, text: storedText });
            setMoveFocus(true);
            setSignedOut(false);
          }}
          size="sm"
          variant="secondary"
        >
          {storedText ? t("note.edit") : t("note.add")}
        </Button>
      </section>
    );
  }

  const body = cleanNote(draft.text);
  const tooLong = body.length > NOTE_MAX;
  const save = (text: string) => mutate({ body: text, version: draft.version });
  // The user's text beside another version: a choice to make. Not after a refused delete of an untouched
  // note ("other"): the editor holds the stored note then, and Save and Cancel mean what they always do.
  const choosing = draft.conflict === "mine";

  return (
    <section className="flex flex-col gap-3">
      <Heading as="h2">{t("note.heading")}</Heading>
      <form
        className="flex max-w-prose flex-col gap-3"
        onFocus={() => setMoveFocus(true)}
        onSubmit={(e) => {
          e.preventDefault();
          if (isPending || tooLong) return;
          if (isEdited(draft)) save(body);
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
        {/* Always mounted: a live region only announces changes to itself. Empty, it must not add a gap. */}
        <div className="empty:-mt-3" role="status">
          {draft.conflict && (
            // Keyed by the version it reports: a second refusal is a new one, and takes the focus again.
            <Refusal key={draft.version}>
              {t(
                draft.conflict === "other"
                  ? "editor.conflict.notDeleted"
                  : draft.version
                    ? "editor.conflict.changed"
                    : "editor.conflict.deleted",
              )}
            </Refusal>
          )}
        </div>
        {choosing && draft.version && (
          <div className="flex flex-col gap-1 rounded-lg border border-ink/15 p-3">
            <p className="text-sm font-medium">{t("editor.conflict.other")}</p>
            <Biography text={draft.opened} />
          </div>
        )}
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
          {/* After a refusal the draft is judged and saved against the stored note, so with the user's text in
              it these two are the choice. */}
          <Button isPending={isPending} size="sm" type="submit">
            {t(choosing ? "editor.conflict.saveMine" : "editor.save")}
          </Button>
          <Button isPending={isPending} onPress={close} size="sm" variant="tertiary">
            {t(choosing ? "editor.conflict.discardMine" : "editor.cancel")}
          </Button>
          {storedText && (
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
                  save("");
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
