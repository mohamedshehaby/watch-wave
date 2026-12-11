"use client";

import React from "react";
import { I18nProvider, RouterProvider } from "@heroui/react";
// The raw router on purpose: hrefs are localized here, once, for both the click and the rendered `href`.
// eslint-disable-next-line no-restricted-imports
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { intlLocale } from "@/i18n/format";
import { localizeHref } from "@/i18n/href";

/**
 * v2 wired the router through `<NextUIProvider navigate={router.push}>`.
 * HeroUI v3 ships no provider, but its Link/MenuItem/Button are React Aria
 * components underneath, so React Aria's own RouterProvider (re-exported by
 * `@heroui/react`) has to receive the router — otherwise every `href` falls
 * back to a full document load instead of a client-side navigation.
 *
 * It is also where HeroUI hrefs get their locale: `useHref` prefixes the rendered
 * `href` and `navigate` the client-side push, so `paths.*` stays locale-free.
 * React Aria gets its locale (its own strings, RTL keyboard and overlay behaviour)
 * from `I18nProvider` in both languages: without one it follows the browser's
 * language, so an Arabic browser on an English page would get RTL overlays and
 * Arabic built-in strings inside an LTR page. The server already rendered `en-US`,
 * so the English HTML is unchanged.
 */
export function AriaRouterProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const locale = useLocale();

  const routed = (
    <RouterProvider
      navigate={(href) => router.push(localizeHref(href, locale))}
      useHref={(href) => localizeHref(href, locale)}
    >
      {children}
    </RouterProvider>
  );

  return <I18nProvider locale={intlLocale(locale)}>{routed}</I18nProvider>;
}
