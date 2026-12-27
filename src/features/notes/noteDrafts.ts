import { useSyncExternalStore } from "react";
import { cleanNote, type StoredNote } from "@/lib/notes";

/**
 * `opened` is the note when the editor was opened: what "unsaved changes" and "no edits" are judged against.
 * `version` is that note's `updatedAt` (null: there was none), which a save sends so the server can refuse to
 * write over a note changed elsewhere since. `conflict`: it did refuse; `opened` and `version` are then the
 * stored note it answered with, which the editor shows beside the user's text.
 */
export type NoteDraft = { opened: string; version: string | null; text: string; conflict?: boolean };

// Open editors by user and title, kept outside React so a draft survives leaving the page, and a save that
// fails after it. Memory only: localStorage would outlive sign-out. Not the React Query cache: it notifies
// asynchronously, which makes a controlled textarea's caret jump. Written only in the browser.
const drafts = new Map<string, NoteDraft>();
const listeners = new Set<() => void>();

const warn = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  event.returnValue = "";
};

export const isEdited = (draft: NoteDraft) => cleanNote(draft.text) !== draft.opened;

export function setNoteDraft(key: string, draft: NoteDraft | null): void {
  if (draft) drafts.set(key, draft);
  else drafts.delete(key);
  // Any page: a full load drops the drafts of titles the user has left, too.
  if (Array.from(drafts.values()).some(isEdited)) window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
  listeners.forEach((notify) => notify());
}

/**
 * A save was refused because the note changed elsewhere: the text stays, and the stored note is what the draft
 * is judged and saved against from now on. Nothing for an editor closed meanwhile.
 */
export function rebaseNoteDraft(key: string, stored: StoredNote): void {
  const draft = drafts.get(key);
  if (draft) setNoteDraft(key, { ...draft, opened: stored.body ?? "", version: stored.updatedAt, conflict: true });
}

/** Before ending the session: nothing typed may stay in the tab, and no beforeunload prompt may hold it open. */
export function dropNoteDrafts(): void {
  drafts.clear();
  window.removeEventListener("beforeunload", warn);
  listeners.forEach((notify) => notify());
}

/**
 * Drops the drafts and answers true, unless one has unsaved changes and the user wants to keep it.
 * `question` is the caller's translated `common.userMenu.unsavedNote`.
 */
export function confirmDropNoteDrafts(question: string): boolean {
  const unsaved = Array.from(drafts.values()).some(isEdited);
  if (unsaved && !window.confirm(question)) return false;
  dropNoteDrafts();
  return true;
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

/** The open editor for this key, null when closed. */
export const useNoteDraft = (key: string): NoteDraft | null =>
  useSyncExternalStore(subscribe, () => drafts.get(key) ?? null, () => null);
