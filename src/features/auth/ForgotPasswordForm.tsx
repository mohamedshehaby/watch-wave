"use client";

import React, { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { requestPasswordReset, type EmailRequestState } from "@/lib/actions/passwordReset";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";
import { useAuthError } from "@/features/auth/useAuthError";

function ForgotPasswordForm() {
  const t = useTranslations("auth.client");
  const errorText = useAuthError();
  const locale = useLocale();
  // The action has no page: the locale picks the language of the email and of its link.
  const [state, action] = useActionState(
    (prev: EmailRequestState, formData: FormData) => requestPasswordReset(prev, formData, locale),
    {},
  );

  if (state.sent) {
    return (
      <p role="status" className="text-neutral-300">
        {t("forgot.sent")}
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-sm text-neutral-400">{t("forgot.intro")}</p>
      <LabeledTextField
        name="email"
        label={t("fields.email")}
        type="email"
        required
        isInvalid={!!state.error}
        errorMessage={errorText(state.error)}
      />
      <FormSubmitButton>{t("forgot.submit")}</FormSubmitButton>
    </form>
  );
}

export default ForgotPasswordForm;
