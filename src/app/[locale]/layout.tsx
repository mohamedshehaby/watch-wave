import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import "../globals.css";
import Providers, { ThemeScript } from "@/providers/providers";
import React from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { isLocale } from "@/i18n/href";
import { isRtl, routing } from "@/i18n/routing";
import { clientMessages, messages } from "@/i18n/messages";
import { DEFAULT_DESCRIPTION, localeRobots, SITE_NAME } from "@/lib/metadata";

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
  const t = await getTranslations({ locale, namespace: "common.a11y" });

  return (
    // Dark is what the server renders for everyone; THEME_SCRIPT swaps the class, `data-theme` and `color-scheme`
    // before first paint for a visitor who chose light or system (hence suppressHydrationWarning: React must
    // not put the server's values back).
    <html lang={locale} dir={rtl ? "rtl" : undefined} className="dark" data-theme="dark" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className={rtl ? arabic.className : inter.className}>
        <NextIntlClientProvider messages={clientMessages(messages[locale])}>
          <Providers>
            {/* First in the tab order, hidden until focused. A plain anchor: it is a fragment on this page. */}
            <a
              className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:shadow-lg focus:ring-2 focus:ring-focus focus:outline-hidden"
              href="#main"
            >
              {t("skipToContent")}
            </a>
            <Navbar />
            {/* tabIndex so the skip link moves focus here in every browser; it changes no layout. */}
            <main className="outline-hidden" id="main" tabIndex={-1}>
              {children}
            </main>
            <Footer locale={locale} />
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
