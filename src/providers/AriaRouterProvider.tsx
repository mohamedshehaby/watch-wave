"use client";

import React from "react";
import { RouterProvider } from "@heroui/react";
import { useRouter } from "next/navigation";

/**
 * v2 wired the router through `<NextUIProvider navigate={router.push}>`.
 * HeroUI v3 ships no provider, but its Link/MenuItem/Button are React Aria
 * components underneath, so React Aria's own RouterProvider (re-exported by
 * `@heroui/react`) has to receive the router — otherwise every `href` falls
 * back to a full document load instead of a client-side navigation.
 */
export function AriaRouterProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();

  return (
    <RouterProvider navigate={(href) => router.push(href)}>
      {children}
    </RouterProvider>
  );
}
