"use client";

import React, { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { requestPasswordReset } from "@/lib/actions/passwordReset";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";
import { useAuthError } from "@/features/auth/useAuthError";

function ForgotPasswordForm() {
  const t = useTranslations("auth.client");
  const errorText = useAuthError();
  const locale = useLocale();
  // The server action itself, never a client closure: only a server reference makes a form that posts
  // before hydration. The action has no page, so the locale (the email's language) rides in the form.
  const [state, action] = useActionState(requestPasswordReset, {});

  if (state.sent) {
    return (
      <p role="status" className="text-ink-soft">
        {t("forgot.sent")}
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <p className="text-sm text-ink-muted">{t("forgot.intro")}</p>
      <LabeledTextField
        name="email"
        label={t("fields.email")}
        type="email"
        autoComplete="email"
        required
        isInvalid={!!state.error}
        errorMessage={errorText(state.error)}
      />
      <FormSubmitButton>{t("forgot.submit")}</FormSubmitButton>
    </form>
  );
}

export default ForgotPasswordForm;
