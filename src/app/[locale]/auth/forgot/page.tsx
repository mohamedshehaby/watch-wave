import React from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations, setRequestLocale } from "next-intl/server";
import AuthShell from "@/features/auth/AuthShell";
import ForgotPasswordForm from "@/features/auth/ForgotPasswordForm";
import { toLocale } from "@/i18n/href";
import { buildMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("auth.titles"), getLocale()]);
  return buildMetadata({ title: t("forgot"), locale });
}

export default async function ForgotPasswordPage({ params }: PageProps<"/[locale]/auth/forgot">) {
  // A static page: next-intl needs the locale set here to prerender it.
  setRequestLocale(toLocale((await params).locale));
  const t = await getTranslations("auth.titles");
  return (
    <AuthShell title={t("forgot")}>
      <ForgotPasswordForm />
    </AuthShell>
  );
}
