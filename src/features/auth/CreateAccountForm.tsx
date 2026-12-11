"use client";

import React, { useActionState } from "react";
import { signIn } from "next-auth/react";
import * as actions from "@/lib/actions";
import type { CreateAccountFormState } from "@/lib/actions/createAccount";
import { paths } from "@/app/paths";
import { localizeHref } from "@/i18n/href";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";

// React resets the form after an action, so the credentials come from the submitted FormData.
async function submit(
  prev: CreateAccountFormState,
  formData: FormData,
): Promise<CreateAccountFormState> {
  const result = await actions.createAccount(prev, formData);
  if (!result.success) return result;
  // The account exists by now, so a network failure here is not a crash.
  const signedIn = await signIn("credentials", {
    email: String(formData.get("email")),
    password: String(formData.get("password")),
    redirect: false,
  }).catch(() => null);
  if (!signedIn?.ok)
    return { errors: { _form: ["Account created. Please sign in."] } };
  // Full load, not router.push: useCurrentUser caches "signed out" with staleTime Infinity.
  // The page's own language: this runs outside a component, so there is no useLocale().
  window.location.assign(localizeHref(paths.home(), document.documentElement.lang));
  return result;
}

function CreateAccountForm() {
  const [formState, action] = useActionState(submit, { errors: {} });

  return (
    <form action={action} className="flex flex-col gap-4">
      <LabeledTextField
        name={"name"}
        label="Name"
        type="text"
        isInvalid={!!formState.errors.name}
        errorMessage={formState.errors.name?.join(", ")}
      />
      <LabeledTextField
        label="Email"
        type="email"
        name={"email"}
        isInvalid={!!formState.errors.email}
        errorMessage={formState.errors.email?.join(", ")}
      />
      <LabeledTextField
        label="Password"
        type="password"
        name={"password"}
        isInvalid={!!formState.errors.password}
        errorMessage={formState.errors.password?.join(", ")}
      />
      <p className="text-danger">{formState.errors._form}</p>
      <FormSubmitButton>Create Account</FormSubmitButton>
    </form>
  );
}

export default CreateAccountForm;
