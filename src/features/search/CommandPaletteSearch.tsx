"use client";
import React, { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  PALETTE_RESULT_LIMIT, buildPaletteRows, moveActiveIndex,
} from "@/features/search/paletteRows";
import type { Paginated, SearchHit } from "@/lib/types";

/** Long enough that a typed word is one request, short enough to feel live. */
export const PALETTE_DEBOUNCE_MS = 250;

/** A repeat of the same query inside a minute reuses the cached page; the
 * Route Handler caches for the same 60s, so the two layers agree. */
const PALETTE_STALE_TIME_MS = 60_000;

/** The navbar SearchBox carries the same accessible name, so the harness
 * addresses this input by id instead. */
export const PALETTE_INPUT_ID = "command-palette-input";

const LISTBOX_ID = "command-palette-listbox";

async function fetchHits(query: string): Promise<SearchHit[]> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  if (!response.ok) throw new Error(`/api/search responded ${response.status}`);
  const page = (await response.json()) as Paginated<SearchHit>;
  return page.items.slice(0, PALETTE_RESULT_LIMIT);
}

/**
 * The palette's body: a text field, a debounced query against /api/search, and
 * a keyboard-driven result list. Deliberately free of any overlay component so
 * the whole keyboard flow is unit-testable; CommandPaletteDialog wraps it.
 */
function CommandPaletteSearch({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(value.trim()), PALETTE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);

  const { data, isError } = useQuery({
    queryKey: ["palette-search", debouncedQuery],
    queryFn: () => fetchHits(debouncedQuery),
    enabled: debouncedQuery.length > 0,
    staleTime: PALETTE_STALE_TIME_MS,
    retry: false,
  });

  const rows = buildPaletteRows(isError ? [] : (data ?? []), debouncedQuery);

  // Send the highlight back to the top whenever the row list itself changes.
  // Adjusting state during render (rather than in an effect) avoids an extra
  // render pass and the set-state-in-effect lint rule, matching SearchBox.tsx.
  const rowsKey = rows.map((row) => row.key).join("|");
  const [syncedRowsKey, setSyncedRowsKey] = useState(rowsKey);
  if (rowsKey !== syncedRowsKey) {
    setSyncedRowsKey(rowsKey);
    setActiveIndex(0);
  }

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => moveActiveIndex(index, 1, rows.length));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => moveActiveIndex(index, -1, rows.length));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[activeIndex];
      if (row) go(row.href);
    }
  };

  const activeRow = rows[activeIndex];

  return (
    <div className="flex w-full flex-col gap-2">
      <input
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        id={PALETTE_INPUT_ID}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Search movies, series and people..."
        aria-label="Search movies, series and people"
        aria-activedescendant={activeRow ? `${LISTBOX_ID}-${activeRow.key}` : undefined}
        className="h-11 w-full rounded-[8px] bg-[#27272a] px-3 text-base text-white outline-none placeholder:text-white/40 focus:ring-1 focus:ring-white/40"
      />

      {isError && (
        <p className="py-8 text-center text-sm text-white/60">Search is unavailable</p>
      )}

      {!isError && rows.length > 0 && (
        <ul
          id={LISTBOX_ID}
          role="listbox"
          aria-label="Search results"
          className="max-h-[60vh] overflow-y-auto"
        >
          {rows.map((row, index) => (
            <li
              key={row.key}
              id={`${LISTBOX_ID}-${row.key}`}
              role="option"
              aria-selected={index === activeIndex}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => go(row.href)}
              className={`flex cursor-pointer items-center gap-3 rounded-[8px] px-2 py-2 ${
                index === activeIndex ? "bg-white/10" : ""
              }`}
            >
              <span className="relative h-12 w-8 shrink-0 overflow-hidden rounded-[4px] bg-[#27272a]">
                {row.imageUrl && (
                  <Image fill alt="" src={row.imageUrl} className="object-cover" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-white/90">{row.title}</span>
              {row.subtitle && <span className="shrink-0 text-xs text-white/50">{row.subtitle}</span>}
              {row.kindLabel && (
                <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-white/50">
                  {row.kindLabel}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default CommandPaletteSearch;
