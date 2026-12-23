"use client";

import React, { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { resetPassword } from "@/lib/actions/passwordReset";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";
import { useAuthError } from "@/features/auth/useAuthError";

function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPassword, { errors: {} });
  const t = useTranslations("auth.client");
  const errorText = useAuthError();
  // The action has no page: the locale (the notice email's language) rides in the form, as in ForgotPasswordForm.
  const locale = useLocale();
  const formError = state.errors._form?.[0];

  if (state.done) {
    return (
      <p role="status" className="text-ink-soft">
        {t("reset.done")}{" "}
        <Link className="text-ink underline" href={paths.auth()}>
          {t("signIn")}
        </Link>
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="locale" value={locale} />
      <LabeledTextField
        name="password"
        label={t("fields.newPassword")}
        type="password"
        autoComplete="new-password"
        required
        isInvalid={!!state.errors.password}
        errorMessage={errorText(state.errors.password?.[0])}
      />
      {formError && (
        <p className="text-danger" role="alert">
          {errorText(formError === "failed" ? "resetFailed" : formError)}{" "}
          <Link className="underline" href={paths.forgotPassword()}>
            {t("reset.requestNewLink")}
          </Link>
        </p>
      )}
      <FormSubmitButton>{t("reset.submit")}</FormSubmitButton>
    </form>
  );
}

export default ResetPasswordForm;
