"use client";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";

import React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 10,
      // Coming back to the tab re-read every stale query on the page (eight server actions on a signed-in
      // detail page). Nothing here needs it: a query is read again when its component mounts or it is invalidated.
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
