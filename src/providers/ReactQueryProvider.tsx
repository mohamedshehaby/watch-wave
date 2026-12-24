"use client";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";

import React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 10,
      // Coming back to the tab re-read every stale query on the page (eight server actions on a signed-in
      // detail page). Off by default; the detail pages' five controls turn it back on, because they write
      // from what they show, and share one request for it (features/library/titleState.ts).
      refetchOnWindowFocus: false,
    },
  },
});

function ReactQueryProvider({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ReactQueryDevtools initialIsOpen={false} />
      {children}
    </QueryClientProvider>
  );
}

export default ReactQueryProvider;
