"use client";
import React from "react";
import { SessionProvider } from "next-auth/react";
import { Toast } from "@heroui/react";
import ReactQueryProvider from "@/providers/ReactQueryProvider";
import { AriaRouterProvider } from "@/providers/AriaRouterProvider";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SessionProvider>
        <ReactQueryProvider>
          <AriaRouterProvider>
            <Toast.Provider />
            {children}
          </AriaRouterProvider>
        </ReactQueryProvider>
      </SessionProvider>
    </>
  );
}
