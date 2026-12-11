"use client";

import React, { useActionState } from "react";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { resetPassword } from "@/lib/actions/passwordReset";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";

function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPassword, { errors: {} });

  if (state.done) {
    return (
      <p role="status" className="text-neutral-300">
        Your password was updated and other sessions were signed out.{" "}
        <Link className="text-white underline" href={paths.auth()}>
          Sign in
        </Link>
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <LabeledTextField
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        isInvalid={!!state.errors.password}
        errorMessage={state.errors.password?.join(", ")}
      />
      {state.errors._form && (
        <p className="text-danger" role="alert">
          {state.errors._form}{" "}
          <Link className="underline" href={paths.forgotPassword()}>
            Request a new link
          </Link>
        </p>
      )}
      <FormSubmitButton>Set new password</FormSubmitButton>
    </form>
  );
}

export default ResetPasswordForm;
