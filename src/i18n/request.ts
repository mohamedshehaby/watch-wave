import { getRequestConfig } from "next-intl/server";
import { isLocale } from "./href";
import { messages } from "./messages";
import { requestLocale } from "./server";

/**
 * next-intl's per-request configuration. The locale is the `[locale]` root param; an explicit
 * `locale` (e.g. `getTranslations({ locale })` in a server action, which has no root params) wins.
 * `timeZone` is pinned to UTC because every date rule in this app is a UTC date.
 */
export default getRequestConfig(async ({ locale: override }) => {
  const locale = isLocale(override) ? override : await requestLocale();
  return { locale, messages: messages[locale], timeZone: "UTC" };
});
