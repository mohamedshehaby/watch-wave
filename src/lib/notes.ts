/** Longest note, in JavaScript characters (what the editor counts), after cleanNote. */
export const NOTE_MAX = 2000;
export const NOTES_QUERY_MAX = 100;

export const NOTE_TOO_LONG = `Notes can be up to ${NOTE_MAX} characters.`;

/** The text as it is stored: no NUL (Postgres refuses it), trimmed, inner line breaks kept. */
export const cleanNote = (text: string): string => text.replace(/\0/g, "").trim();

/** The search as it is run and shown. Cut by code point, so an emoji at the limit is never halved. */
export const cleanNotesQuery = (q: string): string =>
  Array.from(cleanNote(q)).slice(0, NOTES_QUERY_MAX).join("").trim();
