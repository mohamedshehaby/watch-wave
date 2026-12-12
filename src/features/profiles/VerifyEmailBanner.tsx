"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { Alert, Button } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";
import { resendVerification } from "@/lib/actions/passwordReset";

/** Shown on /profiles to credentials users whose email is unverified. Never blocks anything. */
function VerifyEmailBanner() {
  const [status, setStatus] = React.useState<"idle" | "pending" | "sent" | "failed">("idle");
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("account.client.verify");

  async function resend() {
    setStatus("pending");
    try {
      const result = await resendVerification(locale);
      if ("error" in result) {
        // Signed out meanwhile: the server view redirects to /auth.
        router.refresh();
        return;
      }
      setStatus("sent");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <Alert status="accent">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{t("title")}</Alert.Title>
        <Alert.Description>
          {t(status === "sent" ? "sent" : status === "failed" ? "failed" : "prompt")}
        </Alert.Description>
      </Alert.Content>
      {status !== "sent" && (
        <Button isPending={status === "pending"} onPress={() => void resend()} size="sm" variant="secondary">
          {t("resend")}
        </Button>
      )}
    </Alert>
  );
}

export default VerifyEmailBanner;
