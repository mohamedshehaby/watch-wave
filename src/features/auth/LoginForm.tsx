import React from "react";
import { Button, Spinner } from "@heroui/react";
import { SubmitHandler, useForm } from "react-hook-form";
import { noteSignIn } from "@/lib/authHint";
import { signIn } from "next-auth/react";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { useLocale, useTranslations } from "next-intl";
import { localizeHref } from "@/i18n/href";
import { useMutation } from "@tanstack/react-query";
import LabeledTextField from "@/features/auth/LabeledTextField";
import { PRIMARY_SUBMIT_BUTTON_CLASSES } from "@/features/auth/FormSubmitButton";
import { getSignInLanding } from "@/lib/actions/preferences";
import { TOO_MANY_ATTEMPTS } from "@/lib/authCodes";
import { startPath } from "@/lib/preferences";
import { useAuthError } from "@/features/auth/useAuthError";

// Messages are codes: the form shows `auth.client.errors.<code>`.

// Checked with react-hook-form's own rules, not a schema library: this form is behind every card's heart
// (the sign-in modal), so what it imports ships to every page. The server decides; these only save a round
// trip. No maximum length here: the 72-byte rule is for new passwords only.
type LoginSchemaType = { email: string; password: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function LoginForm() {
  const locale = useLocale();
  const t = useTranslations("auth.client");
  const tA11y = useTranslations("common.a11y");
  const errorText = useAuthError();
  const {
    isPending,
    data: result,
    mutate: login,
  } = useMutation({
    mutationFn: async ({ email, password }: LoginSchemaType) => {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      }).catch(() => null);

      // The request never completed (offline, a 5xx with no JSON): not a wrong password, so do not say so.
      if (!result) return { error: "unreachable" };
      if (result.error) {
        // Rate limited (says nothing about existence), else one message whatever the server said.
        return { error: result.error === TOO_MANY_ATTEMPTS ? "tooManyAttempts" : "invalidCredentials" };
      }
      // The user's start page and language (/profiles#preferences); any failure is the home page in this language.
      const landing = await getSignInLanding().catch(() => null);
      // A lookup that started signed out can answer after the sign-in and write the hint again. Every action
      // this tab queued before this point has answered, so deleting it here is final; the time noted with it
      // tells a lookup still on its way in another tab that its "signed out" is out of date.
      noteSignIn();
      // Full load, not router.push: useCurrentUser caches the signed-out user with staleTime Infinity.
      window.location.assign(
        localizeHref(landing ? startPath(landing.startPage) : paths.home(), landing?.language ?? locale),
      );
      return { error: undefined };
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginSchemaType>();

  const handleLogin: SubmitHandler<LoginSchemaType> = (data) => {
    void login(data);
  };

  return (
    <>
      <form
        className="flex flex-col gap-4"
        onSubmit={handleSubmit(handleLogin)}
      >
        <LabeledTextField
          {...register("email", { required: "emailInvalid", pattern: { value: EMAIL, message: "emailInvalid" } })}
          label={t("fields.email")}
          type="email"
          autoComplete="email"
          required
          isInvalid={!!errors.email}
          errorMessage={errorText(errors.email?.message)}
        />
        <LabeledTextField
          {...register("password", { required: "passwordTooShort", minLength: { value: 8, message: "passwordTooShort" } })}
          label={t("fields.password")}
          type="password"
          autoComplete="current-password"
          required
          isInvalid={!!errors.password}
          errorMessage={errorText(errors.password?.message)}
        />
        <Link className="-mt-2 self-end text-sm text-ink-muted hover:underline" href={paths.forgotPassword()}>
          {t("login.forgot")}
        </Link>

        <p role="alert" className="text-danger">{errorText(result?.error)}</p>

        <Button
          isPending={isPending}
          type="submit"
          variant="primary"
          size="lg"
          className={PRIMARY_SUBMIT_BUTTON_CLASSES}
        >
          {({ isPending: isSubmitting }) => (
            <>
              {isSubmitting && <Spinner color="current" size="sm" aria-label={tA11y("loading")} />}
              {t("login.submit")}
            </>
          )}
        </Button>
      </form>

    </>
  );
}

export default LoginForm;
