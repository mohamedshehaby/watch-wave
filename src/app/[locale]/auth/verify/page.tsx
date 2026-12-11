import React from "react";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import AuthShell from "@/features/auth/AuthShell";
import InvalidLink from "@/features/auth/InvalidLink";
import { confirmEmailVerification } from "@/lib/authEmails";
import { buildMetadata } from "@/lib/metadata";

export const metadata: Metadata = { ...buildMetadata({ title: "Verify email" }), referrer: "no-referrer" };

/** Consumes the token on GET: even a mail scanner opening the link proves the mail reached the inbox. */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  let verified = false;
  try {
    verified = await confirmEmailVerification(token);
  } catch (err) {
    const { name, code } = (err ?? {}) as { name?: string; code?: string };
    console.error("email verification failed", { name, code });
  }
  return (
    <AuthShell title="Verify email">
      {verified ? (
        <p className="text-neutral-300">
          Your email is verified.{" "}
          <Link className="text-white underline" href={paths.profiles()}>
            Go to your account
          </Link>
        </p>
      ) : (
        <InvalidLink href={paths.profiles()} action="Go to your account" />
      )}
    </AuthShell>
  );
}
