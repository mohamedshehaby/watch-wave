import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import "../globals.css";
import Providers from "@/providers/providers";
import React from "react";
import Navbar from "@/components/Navbar";
import { isLocale } from "@/i18n/href";
import { isRtl, routing } from "@/i18n/routing";
import { clientMessages, messages } from "@/i18n/messages";
import { DEFAULT_DESCRIPTION, localeRobots, SITE_NAME } from "@/lib/metadata";
import { THEME_SCRIPT } from "@/lib/theme";

const inter = Inter({ subsets: ["latin"] });

// Not preloaded: a preload would be sent with every English page too. Arabic pages fetch it on first paint.
const arabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: false,
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale) || locale === routing.defaultLocale) {
    return { title: SITE_NAME, description: DEFAULT_DESCRIPTION };
  }
  const t = await getTranslations({ locale, namespace: "common.site" });
  // A page that sets its own `robots` (the shared list) replaces this; every other page inherits it.
  return { title: SITE_NAME, description: t("description"), robots: localeRobots(locale) };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const rtl = isRtl(locale);

  return (
    // Dark is what the server renders for everyone; THEME_SCRIPT swaps the class, `data-theme` and `color-scheme`
    // before first paint for a visitor who chose light or system (hence suppressHydrationWarning: React must
    // not put the server's values back).
    <html lang={locale} dir={rtl ? "rtl" : undefined} className="dark" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className={rtl ? arabic.className : inter.className}>
        <NextIntlClientProvider messages={clientMessages(messages[locale])}>
          <Providers>
            <Navbar />
            <main>{children}</main>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
