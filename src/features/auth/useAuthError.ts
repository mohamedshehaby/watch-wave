import { useTranslations } from "next-intl";
import type { Messages } from "@/i18n/messages";

type ErrorKey = keyof Messages["auth"]["client"]["errors"];

/** Turns an error code from an auth action or schema into its message in the page's language. */
export function useAuthError() {
  const t = useTranslations("auth.client.errors");
  return (code: string | undefined) => (code ? t(code as ErrorKey) : undefined);
}
