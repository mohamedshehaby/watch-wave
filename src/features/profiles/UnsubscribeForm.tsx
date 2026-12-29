"use client";

import React, { useActionState } from "react";
import { useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import { Link } from "@/i18n/navigation";
import { unsubscribeNewEpisodes } from "@/lib/actions/unsubscribe";

/**
 * The unsubscribe page's body: one button for a link whose signature the page has checked (`link`), and
 * the same generic line, with no button, for any other link. Nothing changes until the button is pressed.
 */
function UnsubscribeForm({ link }: { link: { userId: string; signature: string } | null }) {
  const t = useTranslations("account.client.unsubscribe");
  // The server action itself, never a client closure: only a server reference makes a form that posts
  // before hydration and without JavaScript (see ForgotPasswordForm), which a mail app's browser may need.
  const [state, action] = useActionState(unsubscribeNewEpisodes, {});
  const status = link ? state.status : "invalid";

  if (status === "done" || status === "invalid") {
    return (
      <p role="status" className="text-ink-soft">
        {t(status)}{" "}
        <Link className="text-ink underline" href={paths.profiles("preferences")}>
          {t("preferences")}
        </Link>
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="u" value={link?.userId} />
      <input type="hidden" name="s" value={link?.signature} />
      <p className="text-ink-soft">{t("intro")}</p>
      {status === "failed" && (
        <p role="alert" className="text-sm text-danger">
          {t("failed")}
        </p>
      )}
      <FormSubmitButton>{t("submit")}</FormSubmitButton>
    </form>
  );
}

export default UnsubscribeForm;
