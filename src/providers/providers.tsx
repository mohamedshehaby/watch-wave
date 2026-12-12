"use client";
import React from "react";
import { SessionProvider } from "next-auth/react";
import { Spinner, Toast } from "@heroui/react";
import { useTranslations } from "next-intl";
import ReactQueryProvider from "@/providers/ReactQueryProvider";
import { AriaRouterProvider } from "@/providers/AriaRouterProvider";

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

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SessionProvider>
        <ReactQueryProvider>
          <AriaRouterProvider>
            <ToastProvider />
            {children}
          </AriaRouterProvider>
        </ReactQueryProvider>
      </SessionProvider>
    </>
  );
}
