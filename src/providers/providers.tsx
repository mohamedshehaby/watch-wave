"use client";
import React from "react";
import { Spinner, Toast } from "@heroui/react";
import { useTranslations } from "next-intl";
import ReactQueryProvider from "@/providers/ReactQueryProvider";
import { AriaRouterProvider } from "@/providers/AriaRouterProvider";
import { paintTheme, readThemeChoice, THEME_SCRIPT } from "@/lib/theme";

/**
 * HeroUI's default toast, with its English close button ("Close") and loading spinner ("Loading") named
 * from `common.a11y`. ponytail: no action button branch (no toast here has one); copy HeroUI's
 * `getDefaultChildren` back in if a toast ever passes `actionProps`.
 */
export function ToastProvider() {
  const t = useTranslations("common.a11y");
  return (
    <Toast.Provider>
      {({ toast }) => {
        const { description, indicator, isLoading, title, variant } = toast.content ?? {};
        return (
          <Toast toast={toast} variant={variant}>
            {indicator === null ? null : (
              <Toast.Indicator variant={variant}>
                {isLoading ? <Spinner color="current" size="sm" aria-label={t("loading")} /> : indicator}
              </Toast.Indicator>
            )}
            <Toast.Content>
              {!!title && <Toast.Title>{title}</Toast.Title>}
              {!!description && <Toast.Description>{description}</Toast.Description>}
            </Toast.Content>
            <Toast.CloseButton aria-label={t("close")} />
          </Toast>
        );
      }}
    </Toast.Provider>
  );
}

/**
 * The no-flash script for `<head>`. In the server's HTML it is a real script and runs before first paint. When React
 * builds the document in the browser instead (a 404), a script it creates never runs and React says so in the dev
 * console; there it is typed as inert data, and the layout effect below does the painting.
 */
export function ThemeScript() {
  return (
    <script
      dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
      suppressHydrationWarning
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
    />
  );
}

export default function Providers({ children }: { children: React.ReactNode }) {
  // A 404 (any `notFound()`) reaches the browser as Next's empty error shell and is rendered on the client, so the
  // inline THEME_SCRIPT never runs there and React writes the server's `class="dark"`. Repaint before first paint.
  // On every other page this sets what the script already set.
  React.useLayoutEffect(() => paintTheme(readThemeChoice()), []);

  return (
    // No next-auth SessionProvider: nothing reads `useSession`, and it fetched /api/auth/session on every page
    // view and tab focus. `signIn`/`signOut` work without it; the session is kept rolling by useCurrentUser.
    <ReactQueryProvider>
      <AriaRouterProvider>
        <ToastProvider />
        {children}
      </AriaRouterProvider>
    </ReactQueryProvider>
  );
}
