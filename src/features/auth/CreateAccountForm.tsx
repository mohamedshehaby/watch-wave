"use client";

import React, { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { clearSignedOutHint } from "@/lib/authHint";
import { signIn } from "next-auth/react";
import * as actions from "@/lib/actions";
import type { CreateAccountFormState } from "@/lib/actions/createAccount";
import { paths } from "@/app/paths";
import { localizeHref } from "@/i18n/href";
import FormSubmitButton from "@/features/auth/FormSubmitButton";
import LabeledTextField from "@/features/auth/LabeledTextField";
import { useAuthError } from "@/features/auth/useAuthError";

// React resets the form after an action, so a refused attempt hands the name and email back as defaults
// (never the password) and the credentials for the sign-in come from the submitted FormData.
// `unconfirmed`: the request failed, so the account may or may not exist.
// `created`: the account exists but the sign-in after it did not go through.
type FormState = CreateAccountFormState & {
  values?: { name: string; email: string };
  unconfirmed?: true;
  created?: true;
};

async function submit(prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? "") };
  // The page's own language: this runs outside a component, so there is no useLocale().
  const locale = document.documentElement.lang;
  let result: CreateAccountFormState;
  try {
    // The locale picks the language of the verification email and of its link.
    result = await actions.createAccount({ errors: {} }, formData, locale);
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
  if (!signedIn?.ok) return { errors: {}, created: true };
  document.cookie = clearSignedOutHint(); // as in LoginForm: no stale "signed out" answer survives the sign-in
  // Full load, not router.push: useCurrentUser caches "signed out" with staleTime Infinity.
  // /welcome offers the preferences once; both of its buttons end at the home page.
  window.location.assign(localizeHref(paths.welcome(), locale));
  return result;
}

function CreateAccountForm() {
  const [formState, action] = useActionState<FormState, FormData>(submit, { errors: {} });
  const t = useTranslations("auth.client");
  const errorText = useAuthError();
  const formError = formState.errors._form?.[0];

  return (
    <form action={action} className="flex flex-col gap-4">
      <LabeledTextField
        name={"name"}
        label={t("fields.name")}
        type="text"
        autoComplete="name"
        defaultValue={formState.values?.name}
        isInvalid={!!formState.errors.name}
        errorMessage={errorText(formState.errors.name?.[0])}
      />
      <LabeledTextField
        label={t("fields.email")}
        type="email"
        autoComplete="email"
        name={"email"}
        defaultValue={formState.values?.email}
        isInvalid={!!formState.errors.email}
        errorMessage={errorText(formState.errors.email?.[0])}
      />
      <LabeledTextField
        label={t("fields.password")}
        type="password"
        autoComplete="new-password"
        name={"password"}
        isInvalid={!!formState.errors.password}
        errorMessage={errorText(formState.errors.password?.[0])}
      />
      <p role="alert" className="text-danger">
        {formState.unconfirmed
          ? t.rich("signUp.unconfirmed", {
              link: (chunks) => (
                <Link className="underline" href={paths.forgotPassword()}>
                  {chunks}
                </Link>
              ),
            })
          : formState.created
            ? t("signUp.created")
            : errorText(formError === "failed" ? "signUpFailed" : formError)}
      </p>
      <FormSubmitButton>{t("signUp.submit")}</FormSubmitButton>
    </form>
  );
}

export default CreateAccountForm;
