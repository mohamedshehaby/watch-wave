import React from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import AuthShell from "@/features/auth/AuthShell";
import InvalidLink from "@/features/auth/InvalidLink";
import { confirmEmailVerification } from "@/lib/authEmails";
import { buildMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("auth.titles"), getLocale()]);
  return { ...buildMetadata({ title: t("verify"), locale }), referrer: "no-referrer" };
}

/** Consumes the token on GET: even a mail scanner opening the link proves the mail reached the inbox. */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const t = await getTranslations("auth");
  let verified = false;
  try {
    verified = await confirmEmailVerification(token);
  } catch (err) {
    const { name, code } = (err ?? {}) as { name?: string; code?: string };
    console.error("email verification failed", { name, code });
  }
  return (
    <AuthShell title={t("titles.verify")}>
      {verified ? (
        <p className="text-neutral-300">
          {t("page.verified")}{" "}
          <Link className="text-white underline" href={paths.profiles()}>
            {t("page.goToAccount")}
          </Link>
        </p>
      ) : (
        <InvalidLink href={paths.profiles()} action={t("page.goToAccount")} />
      )}
    </AuthShell>
  );
}
