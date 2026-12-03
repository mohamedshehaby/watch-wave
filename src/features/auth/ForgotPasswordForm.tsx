"use client";

import React, { useActionState } from "react";
import { requestPasswordReset } from "@/lib/actions/passwordReset";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";

function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, {});

  if (state.sent) {
    return (
      <p role="status" className="text-neutral-300">
        If an account exists for that address, we sent an email with a link to reset your password. The link
        works for 1 hour.
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-sm text-neutral-400">Enter your account&apos;s email and we&apos;ll send you a reset link.</p>
      <LabeledTextField
        name="email"
        label="Email"
        type="email"
        required
        isInvalid={!!state.error}
        errorMessage={state.error}
      />
      <FormSubmitButton>Send reset link</FormSubmitButton>
    </form>
  );
}

export default ForgotPasswordForm;
