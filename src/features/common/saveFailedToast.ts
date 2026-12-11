import { toast } from "@heroui/react";
import { useTranslations } from "next-intl";

/**
 * The one "Could not save. Try again." toast, in the page's language. A hook because a toast is
 * fired from an event handler, which cannot read messages itself:
 * `const saveFailedToast = useSaveFailedToast();` once in the component, then `saveFailedToast()`.
 */
export function useSaveFailedToast(): () => void {
  const t = useTranslations("common.toast");
  return () => {
    toast.danger(t("saveFailed"));
  };
}
