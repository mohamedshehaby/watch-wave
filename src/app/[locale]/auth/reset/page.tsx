import React from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import AuthShell from "@/features/auth/AuthShell";
import InvalidLink from "@/features/auth/InvalidLink";
import ResetPasswordForm from "@/features/auth/ResetPasswordForm";
import { isWellFormedToken } from "@/lib/authTokens";
import { buildMetadata } from "@/lib/metadata";

// The URL carries the token: never send it to another site in a Referer. `same-origin`, not `no-referrer`:
// a plain form post from a no-referrer page carries `Origin: null`, which Next refuses for a server action
// (500), so the form would only work once the page's script had loaded.
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("auth.titles"), getLocale()]);
  return { ...buildMetadata({ title: t("reset"), locale }), referrer: "same-origin" };
}

/** Never consumes the token on GET (mail scanners prefetch links); the form POSTs it to resetPassword. */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const t = await getTranslations("auth");
  return (
    <AuthShell title={t("titles.reset")}>
      {isWellFormedToken(token) ? (
        <ResetPasswordForm token={token} />
      ) : (
        <InvalidLink href={paths.forgotPassword()} action={t("client.reset.requestNewLink")} />
      )}
    </AuthShell>
  );
}
