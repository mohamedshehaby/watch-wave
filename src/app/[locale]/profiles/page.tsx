import React from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import AccountView from "@/features/profiles/AccountView";
import { buildMetadata } from "@/lib/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("account.meta"), getLocale()]);
  return buildMetadata({ title: t("title"), locale });
}

export default function ProfilesPage() {
  return <AccountView />;
}
