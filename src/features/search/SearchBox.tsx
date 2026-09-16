"use client";
import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { paths } from "@/app/paths";
import { cn } from "@/lib/utils";

export const SEARCH_SHELL_CLASSES =
  "flex h-10 items-center gap-2 rounded-[8px] bg-[#27272a] px-3 focus-within:ring-1 focus-within:ring-white/40";

/**
 * Same outer shell/sizing as the real box, but non-interactive: this is what
 * briefly renders (e.g. during static prerendering of routes like
 * `/_not-found` that have no other reason to be dynamic) before
 * `SearchBoxInner`'s `useSearchParams()` resolves, so it must not shift
 * layout or leave a gap.
 */
function SearchBoxFallback({ id, className }: { id: string; className?: string }) {
  return (
    <form role="search" aria-hidden="true" className={cn(SEARCH_SHELL_CLASSES, className)}>
      <input
        id={id}
        type="search"
        disabled
        placeholder="Search..."
        aria-label="Search movies, series and people"
        className="w-full min-w-0 bg-transparent text-sm text-white placeholder:text-white/40 outline-none"
      />
      <button
        type="button"
        disabled
        aria-label="Search"
        className="shrink-0 text-white/60 transition-colors hover:text-white/90"
      >
        <FaMagnifyingGlass size="14" />
      </button>
    </form>
  );
}

function SearchBoxInner({ id, className }: { id: string; className?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentQuery = searchParams.get("q") ?? "";
  const [value, setValue] = useState(currentQuery);
  // Tracks the ?q= value `value` was last synced from, so we can tell a change
  // coming from outside (browser back/forward, a link setting ?q= directly)
  // apart from the user's own typing. Adjusting state during render (rather
  // than in a useEffect) avoids an extra render pass and the
  // set-state-in-effect lint rule; see https://react.dev/learn/you-might-not-need-an-effect.
  const [syncedQuery, setSyncedQuery] = useState(currentQuery);
  if (currentQuery !== syncedQuery) {
    setSyncedQuery(currentQuery);
    setValue(currentQuery);
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = value.trim();
    if (!query) return;
    router.push(paths.search(query));
  };

  return (
    <form role="search" onSubmit={submit} className={cn(SEARCH_SHELL_CLASSES, className)}>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Search..."
        aria-label="Search movies, series and people"
        className="w-full min-w-0 bg-transparent text-sm text-white placeholder:text-white/40 outline-none"
      />
      <button
        type="submit"
        aria-label="Search"
        className="shrink-0 text-white/60 transition-colors hover:text-white/90"
      >
        <FaMagnifyingGlass size="14" />
      </button>
    </form>
  );
}

function SearchBox({ id, className }: { id: string; className?: string }) {
  return (
    <Suspense fallback={<SearchBoxFallback id={id} className={className} />}>
      <SearchBoxInner id={id} className={className} />
    </Suspense>
  );
}

export default SearchBox;
