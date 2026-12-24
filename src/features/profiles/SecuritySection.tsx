"use client";
import React from "react";
import { signIn, signOut } from "next-auth/react";
import { AlertDialog, Button } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { localizeHref } from "@/i18n/href";
import { clearSignedOutHint } from "@/lib/authHint";
import { SettingsCard, SettingsRow } from "@/features/profiles/SettingsCard";
import LabeledTextField from "@/features/auth/LabeledTextField";
import { confirmDropNoteDrafts } from "@/features/notes/noteDrafts";
import { changePassword, setPassword, signOutEverywhere } from "@/lib/actions/account";

type Props = { email: string; hasPassword: boolean };
type PasswordResult = Awaited<ReturnType<typeof changePassword>> | Awaited<ReturnType<typeof setPassword>>;
// The actions' codes, plus `failed` for a call that threw.
type PasswordError = Exclude<Extract<PasswordResult, { error: string }>["error"], "unauthenticated"> | "failed";

/** "Change password" for an account that has one, "Set a password" for one that does not (Google only). */
function PasswordForm({ email, hasPassword }: Props) {
  const [error, setError] = React.useState<PasswordError | null>(null);
  const [pending, setPending] = React.useState(false);
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("account.client.security");
  const mode = hasPassword ? "change" : "set";
  const fieldError = (code: PasswordError) => (error === code ? t(`errors.${code}`) : undefined);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = String(data.get("next") ?? "");
    setPending(true);
    setError(null);
    let result: PasswordResult;
    try {
      result = hasPassword
        ? await changePassword({ current: String(data.get("current") ?? ""), next, locale })
        : await setPassword({ next, locale });
    } catch {
      // The answer may be what was lost, so the message never says the password is unchanged.
      setError("failed");
      setPending(false);
      return;
    }
    if ("ok" in result) {
      // The write ended every session signed in before it, this one included: sign in again with the new
      // password, then a full load (useCurrentUser caches with staleTime Infinity). Pending until it lands.
      const signedIn = await signIn("credentials", { email, password: next, redirect: false }).catch(() => null);
      document.cookie = clearSignedOutHint(); // as in LoginForm: no "signed out" answer survives the sign-in
      window.location.assign(localizeHref(signedIn && !signedIn.error ? paths.profiles() : paths.auth(), locale));
      return;
    }
    setPending(false);
    // Signed out meanwhile: the server view redirects to /auth.
    if (result.error === "unauthenticated") return router.refresh();
    setError(result.error);
    // The account gained or lost its password elsewhere: the refresh brings the other form.
    if (result.error === "noPassword" || result.error === "hasPassword") router.refresh();
  }

  const nextError = error === "passwordTooShort" || error === "passwordTooLong" ? error : null;
  const formError = error && error !== "wrongPassword" && !nextError ? error : null;

  return (
    <form aria-labelledby="security-password" className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
      <div className="flex flex-col gap-0.5">
        <h3 className="font-semibold" id="security-password">
          {t(`${mode}.title`)}
        </h3>
        <p className="text-sm text-muted">{t(`${mode}.note`)}</p>
      </div>
      {hasPassword && (
        <LabeledTextField
          autoComplete="current-password"
          errorMessage={fieldError("wrongPassword")}
          isInvalid={error === "wrongPassword"}
          label={t("fields.current")}
          name="current"
          required
          type="password"
        />
      )}
      <LabeledTextField
        autoComplete="new-password"
        errorMessage={nextError ? t(`errors.${nextError}`) : undefined}
        isInvalid={!!nextError}
        label={t("fields.next")}
        name="next"
        required
        type="password"
      />
      {formError && (
        <p className="text-sm text-danger" role="alert">
          {t(`errors.${formError}`)}
        </p>
      )}
      <div className="flex justify-end">
        <Button isPending={pending} type="submit">
          {t(`${mode}.submit`)}
        </Button>
      </div>
    </form>
  );
}

function SignOutEverywhere() {
  const [isOpen, setIsOpen] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const locale = useLocale();
  const tMenu = useTranslations("common.userMenu");
  const t = useTranslations("account.client.security.everywhere");

  function onOpenChange(open: boolean) {
    setIsOpen(open);
    setFailed(false);
  }

  async function confirm() {
    // Asked before the write, not after it: declining to drop an unsaved note must leave the session alive.
    if (!confirmDropNoteDrafts(tMenu("unsavedNote"))) return;
    setPending(true);
    setFailed(false);
    try {
      await signOutEverywhere();
    } catch {
      setFailed(true);
      setPending(false);
      return;
    }
    // Done, or already signed out: either way this browser's cookie goes too.
    const home = localizeHref(paths.home(), locale);
    try {
      await signOut({ callbackUrl: home });
    } catch {
      window.location.assign(home);
    }
  }

  return (
    <>
      <SettingsRow
        action={
          <Button onPress={() => onOpenChange(true)} variant="tertiary">
            {t("button")}
          </Button>
        }
        description={t("note")}
        title={t("button")}
      />

      <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>{t("dialogTitle")}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t("warning")}</p>
              {failed && (
                <p className="mt-2 text-sm text-danger" role="alert">
                  {t("failed")}
                </p>
              )}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={() => onOpenChange(false)} variant="tertiary">
                {t("cancel")}
              </Button>
              <Button isPending={pending} onPress={() => void confirm()} variant="danger">
                {t("button")}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}

/** The account page's "Security": the password, and ending every session. */
function SecuritySection(props: Props) {
  const t = useTranslations("account.client.security");
  return (
    <SettingsCard description={t("description")} id="security" title={t("title")}>
      <PasswordForm {...props} />
      <div className="border-t border-ink/10 pt-5">
        <SignOutEverywhere />
      </div>
    </SettingsCard>
  );
}

export default SecuritySection;
