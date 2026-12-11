"use client";

import React from "react";
import { I18nProvider, RouterProvider } from "@heroui/react";
// The raw router on purpose: hrefs are localized here, once, for both the click and the rendered `href`.
// eslint-disable-next-line no-restricted-imports
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { intlLocale } from "@/i18n/format";
import { localizeHref } from "@/i18n/href";
import { isRtl } from "@/i18n/routing";

/**
 * v2 wired the router through `<NextUIProvider navigate={router.push}>`.
 * HeroUI v3 ships no provider, but its Link/MenuItem/Button are React Aria
 * components underneath, so React Aria's own RouterProvider (re-exported by
 * `@heroui/react`) has to receive the router — otherwise every `href` falls
 * back to a full document load instead of a client-side navigation.
 *
 * It is also where HeroUI hrefs get their locale: `useHref` prefixes the rendered
 * `href` and `navigate` the client-side push, so `paths.*` stays locale-free.
 * On the Arabic site React Aria gets its locale (its own strings, RTL keyboard
 * and overlay behaviour) from `I18nProvider`; English is left exactly as it was,
 * with no provider.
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

  return isRtl(locale) ? <I18nProvider locale={intlLocale(locale)}>{routed}</I18nProvider> : routed;
}
