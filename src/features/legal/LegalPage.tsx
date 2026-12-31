import React from "react";
import { getTranslations } from "next-intl/server";
import Container from "@/components/Container";
import type { Locale } from "@/i18n/routing";
import { formatDate } from "@/lib/utils";

// Change the date with the text. The privacy page describes what the code really stores and which
// services it reaches: a new table, cookie or third party means a new sentence there.
const UPDATED = "2026-12-31";

const SECTIONS = {
  privacy: ["account", "library", "sharing", "browser", "security", "services", "control", "changes"],
  terms: ["service", "account", "content", "use", "liveTv", "data", "availability", "changes"],
} as const;

/** /privacy and /terms: a title, a date, an intro and short sections. A newline in a message starts a paragraph. */
export default async function LegalPage({ page, locale }: { page: keyof typeof SECTIONS; locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "legal" });
  // The keys come from the constant above; LegalPage.test.tsx pins it to the message files.
  const text = (key: string) => t(`${page}.${key}` as "privacy.title");

  return (
    <Container className="max-w-3xl px-6 lg:px-6">
      <h1 className="text-3xl font-bold">{text("title")}</h1>
      <p className="mt-2 text-sm text-muted">{t("updated", { date: formatDate(UPDATED, locale) ?? UPDATED })}</p>
      <p className="mt-6 leading-7">{text("intro")}</p>
      {SECTIONS[page].map((section) => (
        <section key={section} className="mt-8">
          <h2 className="text-xl font-semibold">{text(`sections.${section}.title`)}</h2>
          {text(`sections.${section}.body`)
            .split("\n")
            .map((paragraph) => (
              <p key={paragraph} className="mt-3 leading-7">
                {paragraph}
              </p>
            ))}
        </section>
      ))}
    </Container>
  );
}
