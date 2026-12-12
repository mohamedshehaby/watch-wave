"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { signOut } from "next-auth/react";
import { AlertDialog, Button, FieldError, Input, Label, TextField } from "@heroui/react";
import { paths } from "@/app/paths";
import { useLocale, useTranslations } from "next-intl";
import { localizeHref } from "@/i18n/href";
import { confirmDropNoteDrafts, dropNoteDrafts } from "@/features/notes/noteDrafts";
import { SettingsRow } from "@/features/profiles/SettingsCard";
import { deleteAccount } from "@/lib/actions/account";

function AccountDangerZone({ email }: { email: string }) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [mismatch, setMismatch] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const router = useRouter();
  const locale = useLocale();
  const tMenu = useTranslations("common.userMenu");
  const t = useTranslations("account.client.danger");

  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  function onOpenChange(open: boolean) {
    setIsOpen(open);
    setTyped("");
    setMismatch(false);
    setFailed(false);
  }

  async function confirm() {
    setPending(true);
    setFailed(false);
    let result: Awaited<ReturnType<typeof deleteAccount>>;
    try {
      result = await deleteAccount({ confirmEmail: typed });
    } catch {
      setFailed(true);
      setPending(false);
      return;
    }
    try {
      if ("ok" in result) {
        dropNoteDrafts();
        // The JWT cookie outlives the deleted row, so end the session too.
        try {
          await signOut({ callbackUrl: localizeHref(paths.home(), locale) });
        } catch {
          // The account is already gone; never report it as a failed delete.
          window.location.assign(localizeHref(paths.home(), locale));
        }
        return;
      }
      if (result.error === "unauthenticated") {
        // Signed out meanwhile: the server view redirects to /auth.
        onOpenChange(false);
        router.refresh();
        return;
      }
      setMismatch(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <SettingsRow
        action={
          <Button
            onPress={() => {
              if (confirmDropNoteDrafts(tMenu("unsavedNote"))) void signOut({ callbackUrl: localizeHref(paths.home(), locale) });
            }}
            variant="tertiary"
          >
            {t("signOut")}
          </Button>
        }
        description={t("signOutNote")}
        title={t("signOut")}
      />
      <div className="border-t border-ink/10" />
      <SettingsRow
        action={
          <Button onPress={() => onOpenChange(true)} variant="danger">
            {t("delete")}
          </Button>
        }
        description={t("deleteNote")}
        title={t("delete")}
      />

      <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-[400px]">
            <AlertDialog.Header>
              <AlertDialog.Heading>{t("dialogTitle")}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p className="mb-4">{t("warning")}</p>
              <TextField
                autoComplete="off"
                isInvalid={mismatch}
                onChange={(v) => {
                  setTyped(v);
                  setMismatch(false);
                }}
                type="email"
                value={typed}
              >
                <Label>{t("confirmLabel")}</Label>
                {/* An email reads left to right in both languages. */}
                <Input dir="ltr" />
                <FieldError>{t("mismatch")}</FieldError>
              </TextField>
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
              <Button
                isDisabled={!matches}
                isPending={pending}
                onPress={() => void confirm()}
                variant="danger"
              >
                {t("delete")}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}

export default AccountDangerZone;
