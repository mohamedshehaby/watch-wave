import * as rootParams from "next/root-params";
import { localizeHref, isLocale } from "./href";
import { routing, type Locale } from "./routing";

/**
 * The locale of the page being rendered, from the `[locale]` segment. Server actions and route
 * handlers have no root params (Next throws there), so they get English: they answer with codes,
 * not sentences, and take an explicit locale argument when they need one (`toLocale` in href.ts).
 *
 * The catch is deliberately bare: Next documents the throw but not an error type to test for. The
 * cost is that any other failure here also shows as English instead of an error; narrow it if
 * Cache Components is ever enabled (root params behave differently there).
 */
export async function requestLocale(): Promise<Locale> {
  try {
    const value = await rootParams.locale();
    return isLocale(value) ? value : routing.defaultLocale;
  } catch {
    return routing.defaultLocale;
  }
}

/** For `redirect(await localized(paths.auth()))`: keeps a server redirect on the visitor's locale. */
export async function localized(href: string): Promise<string> {
  return localizeHref(href, await requestLocale());
}
