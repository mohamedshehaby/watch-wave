"use client";
import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { paths } from "@/app/paths";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

export const SEARCH_SHELL_CLASSES =
  "flex h-10 items-center gap-2 rounded-[8px] bg-surface-secondary px-3 focus-within:ring-1 focus-within:ring-ink/40 in-[.light]:focus-within:ring-2 in-[.light]:focus-within:ring-focus";

/**
 * Same outer shell/sizing as the real box, but non-interactive: this is what
 * briefly renders (e.g. during static prerendering of routes like
 * `/_not-found` that have no other reason to be dynamic) before
 * `SearchBoxInner`'s `useSearchParams()` resolves, so it must not shift
 * layout or leave a gap.
 */
function SearchBoxFallback({ id, className }: { id: string; className?: string }) {
  const t = useTranslations("common.search");
  return (
    <form role="search" aria-hidden="true" className={cn(SEARCH_SHELL_CLASSES, className)}>
      <input
        id={id}
        type="search"
        disabled
        placeholder={t("placeholder")}
        aria-label={t("inputLabel")}
        className="w-full min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-a40 outline-none"
      />
      <button
        type="button"
        disabled
        aria-label={t("submit")}
        className="shrink-0 text-ink/60 transition-colors hover:text-ink/90"
      >
        <FaMagnifyingGlass size="14" />
      </button>
    </form>
  );
}

function SearchBoxInner({ id, className }: { id: string; className?: string }) {
  const t = useTranslations("common.search");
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
        dir="auto"
        placeholder={t("placeholder")}
        aria-label={t("inputLabel")}
        className="w-full min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-a40 outline-none rtl:placeholder-shown:[direction:rtl]"
      />
      <button
        type="submit"
        aria-label={t("submit")}
        className="shrink-0 text-ink/60 transition-colors hover:text-ink/90"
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
