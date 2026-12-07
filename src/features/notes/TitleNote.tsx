"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertDialog, Button, Description, FieldError, TextArea, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import Heading from "@/components/Heading";
import { saveFailedToast } from "@/features/common/saveFailedToast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getNote, setNote } from "@/lib/actions/notes";
import { NOTE_MAX, NOTE_TOO_LONG, cleanNote } from "@/lib/notes";
import type { LibraryMedia } from "@/lib/types";

/**
 * "Your note" on a detail page. Renders nothing signed out or until the note has loaded. Not optimistic:
 * the editor, with everything typed in it, stays open until the server confirms the save.
 */
export default function TitleNote(media: LibraryMedia) {
  const { mediaType, tmdbId } = media;
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const router = useRouter();
  const key = ["titleNote", user?.id, mediaType, tmdbId];
  // null = not editing.
  const [draft, setDraft] = useState<string | null>(null);
  // Once the editor has been open, closing it puts focus back on the button that opens it.
  const [opened, setOpened] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const { data: note } = useQuery({
    queryKey: key,
    queryFn: () => getNote(mediaType, tmdbId),
    enabled: !!user,
  });

  const { mutate, isPending } = useMutation({
    mutationFn: (body: string) => setNote({ ...media, body }),
    onMutate: () => setSignedOut(false),
    onError: () => saveFailedToast(),
    onSuccess: async (result) => {
      if ("error" in result) {
        // Not the usual ["user"] refetch: the section would disappear, and the text with it.
        if (result.error === "unauthenticated") setSignedOut(true);
        return;
      }
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, result.body);
      setDraft(null);
      router.refresh(); // so Back to /notes is not stale
    },
  });

  // An open editor outlives the session lookup: another control may find the user signed out meanwhile.
  if (draft === null && (!user || note === undefined)) return null;

  if (draft === null) {
    return (
      <section className="flex flex-col items-start gap-3">
        <Heading as="h2">Your note</Heading>
        {note && (
          <p className="max-w-prose whitespace-pre-wrap text-white/80 wrap-anywhere" dir="auto">
            {note}
          </p>
        )}
        <Button
          aria-label={note ? "Edit your note" : undefined}
          autoFocus={opened}
          onPress={() => {
            setDraft(note ?? "");
            setOpened(true);
            setSignedOut(false);
          }}
          size="sm"
          variant="secondary"
        >
          {note ? "Edit" : "Add a note"}
        </Button>
      </section>
    );
  }

  const body = cleanNote(draft);
  const tooLong = body.length > NOTE_MAX;

  return (
    <section className="flex flex-col gap-3">
      <Heading as="h2">Your note</Heading>
      <form
        className="flex max-w-prose flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (isPending || tooLong) return;
          if (body === (note ?? "")) setDraft(null);
          else mutate(body);
        }}
      >
        {/* No maxLength: it would silently cut a long paste. */}
        <TextField
          aria-label="Your note"
          autoFocus
          fullWidth
          isInvalid={tooLong}
          isReadOnly={isPending}
          onChange={setDraft}
          validationBehavior="aria"
          value={draft}
        >
          <TextArea className="resize-y" dir="auto" rows={5} />
          <Description>{`Only you can see this. ${body.length} / ${NOTE_MAX}`}</Description>
          <FieldError>{NOTE_TOO_LONG}</FieldError>
        </TextField>
        {signedOut && (
          <p className="text-sm text-danger" role="alert">
            You are signed out, so this was not saved.{" "}
            <a className="underline" href={paths.auth()} rel="noreferrer" target="_blank">
              Sign in in a new tab
            </a>
            , then come back and try again.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button isPending={isPending} size="sm" type="submit">
            Save
          </Button>
          <Button isPending={isPending} onPress={() => setDraft(null)} size="sm" variant="tertiary">
            Cancel
          </Button>
          {note && (
            <Button
              className="ml-auto"
              isPending={isPending}
              onPress={() => setConfirming(true)}
              size="sm"
              variant="danger-soft"
            >
              Delete note
            </Button>
          )}
        </div>
      </form>

      <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>Delete your note?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>This cannot be undone.</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => setConfirming(false)} variant="tertiary">
                Keep it
              </Button>
              <Button
                onPress={() => {
                  setConfirming(false);
                  mutate("");
                }}
                variant="danger"
              >
                Delete
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </section>
  );
}
