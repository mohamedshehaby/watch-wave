"use client";

import React, { useActionState } from "react";
import { Link } from "@/i18n/navigation";
import { signIn } from "next-auth/react";
import * as actions from "@/lib/actions";
import type { CreateAccountFormState } from "@/lib/actions/createAccount";
import { paths } from "@/app/paths";
import { localizeHref } from "@/i18n/href";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";

// React resets the form after an action, so a refused attempt hands the name and email back as defaults
// (never the password) and the credentials for the sign-in come from the submitted FormData.
// `unconfirmed`: the request failed, so the account may or may not exist.
type FormState = CreateAccountFormState & { values?: { name: string; email: string }; unconfirmed?: true };

async function submit(prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? "") };
  let result: CreateAccountFormState;
  try {
    result = await actions.createAccount({ errors: {} }, formData);
  } catch {
    // Offline, a 5xx, a tab older than the current deployment, or Next refusing the request's origin.
    // Uncaught, this replaced the whole app with Next's blank "This page couldn't load". The server may
    // still have created the account (only the response was lost), so never say that it did not.
    return { errors: {}, values, unconfirmed: true };
  }
  if (!result.success) return { ...result, values };
  // The account exists by now, so a network failure here is not a crash.
  const signedIn = await signIn("credentials", {
    email: values.email,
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
  const [formState, action] = useActionState<FormState, FormData>(submit, { errors: {} });

  return (
    <form action={action} className="flex flex-col gap-4">
      <LabeledTextField
        name={"name"}
        label="Name"
        type="text"
        defaultValue={formState.values?.name}
        isInvalid={!!formState.errors.name}
        errorMessage={formState.errors.name?.join(", ")}
      />
      <LabeledTextField
        label="Email"
        type="email"
        name={"email"}
        defaultValue={formState.values?.email}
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
      <p role="alert" className="text-danger">
        {formState.unconfirmed ? (
          <>
            We could not confirm that your account was created. Reload the page and try again. If it then says
            &quot;Email already exists&quot;, sign in or{" "}
            <Link className="underline" href={paths.forgotPassword()}>
              reset your password
            </Link>
            .
          </>
        ) : (
          formState.errors._form
        )}
      </p>
      <FormSubmitButton>Create Account</FormSubmitButton>
    </form>
  );
}

export default CreateAccountForm;
