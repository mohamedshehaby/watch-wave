// One JSON file per namespace and locale, so parallel translation work never meets in one file.
// Adding a namespace: create messages/{en,ar}/<name>.json and add it here (messages.test.ts checks both).
import en_common from "../../messages/en/common.json";
import en_shared from "../../messages/en/shared.json";
import en_auth from "../../messages/en/auth.json";
import en_media from "../../messages/en/media.json";
import en_details from "../../messages/en/details.json";
import en_series from "../../messages/en/series.json";
import en_people from "../../messages/en/people.json";
import en_search from "../../messages/en/search.json";
import en_library from "../../messages/en/library.json";
import en_lists from "../../messages/en/lists.json";
import en_notes from "../../messages/en/notes.json";
import en_pick from "../../messages/en/pick.json";
import en_stats from "../../messages/en/stats.json";
import en_account from "../../messages/en/account.json";
import en_import from "../../messages/en/import.json";
import en_legal from "../../messages/en/legal.json";
import ar_common from "../../messages/ar/common.json";
import ar_shared from "../../messages/ar/shared.json";
import ar_auth from "../../messages/ar/auth.json";
import ar_media from "../../messages/ar/media.json";
import ar_details from "../../messages/ar/details.json";
import ar_series from "../../messages/ar/series.json";
import ar_people from "../../messages/ar/people.json";
import ar_search from "../../messages/ar/search.json";
import ar_library from "../../messages/ar/library.json";
import ar_lists from "../../messages/ar/lists.json";
import ar_notes from "../../messages/ar/notes.json";
import ar_pick from "../../messages/ar/pick.json";
import ar_stats from "../../messages/ar/stats.json";
import ar_account from "../../messages/ar/account.json";
import ar_import from "../../messages/ar/import.json";
import ar_legal from "../../messages/ar/legal.json";
import type { Locale } from "./routing";

const en = {
  common: en_common,
  shared: en_shared,
  auth: en_auth,
  media: en_media,
  details: en_details,
  series: en_series,
  people: en_people,
  search: en_search,
  library: en_library,
  lists: en_lists,
  notes: en_notes,
  pick: en_pick,
  stats: en_stats,
  account: en_account,
  import: en_import,
  legal: en_legal,
};

const ar = {
  common: ar_common,
  shared: ar_shared,
  auth: ar_auth,
  media: ar_media,
  details: ar_details,
  series: ar_series,
  people: ar_people,
  search: ar_search,
  library: ar_library,
  lists: ar_lists,
  notes: ar_notes,
  pick: ar_pick,
  stats: ar_stats,
  account: ar_account,
  import: ar_import,
  legal: ar_legal,
};

export type Messages = typeof en;

/** Every message of every locale. Server Components read any of it through `getTranslations`. */
export const messages: Record<Locale, Messages> = { en, ar: ar as Messages };

/**
 * What the root layout sends to the browser: all of `common`, and the `client` section of every
 * other namespace. Everything else (`shared`, page text, headings, metadata) stays on the server.
 * Code that reaches the browser may therefore only call `useTranslations("common…")` or
 * `useTranslations("<namespace>.client…")`; clientNamespaces.test.ts enforces it.
 */
export function clientMessages(all: Record<string, object>): Record<string, object> {
  const sent: Record<string, object> = { common: all.common };
  for (const [namespace, tree] of Object.entries(all)) {
    if (namespace !== "common" && "client" in tree) sent[namespace] = { client: tree.client };
  }
  return sent;
}
