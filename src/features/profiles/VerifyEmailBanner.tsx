"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { Alert, Button } from "@heroui/react";
import { useLocale } from "next-intl";
import { resendVerification } from "@/lib/actions/passwordReset";

/** Shown on /profiles to credentials users whose email is unverified. Never blocks anything. */
function VerifyEmailBanner() {
  const [status, setStatus] = React.useState<"idle" | "pending" | "sent" | "failed">("idle");
  const router = useRouter();
  const locale = useLocale();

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
        <Alert.Title>Verify your email</Alert.Title>
        <Alert.Description>
          {status === "sent"
            ? "We sent a new link. Check your inbox."
            : status === "failed"
              ? "Could not send the email, try again."
              : "Open the link we emailed you to confirm this address."}
        </Alert.Description>
      </Alert.Content>
      {status !== "sent" && (
        <Button isPending={status === "pending"} onPress={() => void resend()} size="sm" variant="secondary">
          Resend verification email
        </Button>
      )}
    </Alert>
  );
}

export default VerifyEmailBanner;
