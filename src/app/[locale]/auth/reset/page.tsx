import React from "react";
import type { Metadata } from "next";
import { paths } from "@/app/paths";
import AuthShell from "@/features/auth/AuthShell";
import InvalidLink from "@/features/auth/InvalidLink";
import ResetPasswordForm from "@/features/auth/ResetPasswordForm";
import { isWellFormedToken } from "@/lib/authTokens";
import { buildMetadata } from "@/lib/metadata";

// The URL carries the token: never send it onward in a Referer.
export const metadata: Metadata = { ...buildMetadata({ title: "Reset password" }), referrer: "no-referrer" };

/** Never consumes the token on GET (mail scanners prefetch links); the form POSTs it to resetPassword. */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return (
    <AuthShell title="Reset password">
      {isWellFormedToken(token) ? (
        <ResetPasswordForm token={token} />
      ) : (
        <InvalidLink href={paths.forgotPassword()} action="Request a new link" />
      )}
    </AuthShell>
  );
}
