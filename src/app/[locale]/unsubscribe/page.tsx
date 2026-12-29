import React from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import AuthShell from "@/features/auth/AuthShell";
import UnsubscribeForm from "@/features/profiles/UnsubscribeForm";
import { buildMetadata } from "@/lib/metadata";
import { verifyUnsubscribe } from "@/lib/unsubscribeLink";

// The URL carries a user id and its signature: never in an index, and never in a Referer to another site.
// `same-origin`, not `no-referrer` like the other token pages: a plain form post from a no-referrer page
// carries `Origin: null`, which Next refuses for a server action, so the button below would answer 500
// before hydration and without JavaScript. next.config.js sends the same policy as a header.
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("account.unsubscribe"), getLocale()]);
  return { ...buildMetadata({ title: t("title"), locale }), robots: { index: false, follow: false }, referrer: "same-origin" };
}

/**
 * Where the new-episode email's unsubscribe link lands, signed in or not. Opening it changes nothing and
 * reads nothing from the database (mail scanners follow links): it only checks the signature and shows one
 * button, whose POST (`unsubscribeNewEpisodes`) turns the email off. A missing, malformed or wrong
 * signature gets the same page with a generic line and no button.
 */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ u?: string | string[]; s?: string | string[] }>;
}) {
  const { u, s } = await searchParams;
  const t = await getTranslations("account.unsubscribe");
  return (
    <AuthShell title={t("title")}>
      <UnsubscribeForm link={typeof s === "string" && verifyUnsubscribe(u, s) ? { userId: u, signature: s } : null} />
    </AuthShell>
  );
}
