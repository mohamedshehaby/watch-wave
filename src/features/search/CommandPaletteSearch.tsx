"use client";
import React, { useEffect, useState } from "react";
import { paths } from "@/app/paths";
import Image from "next/image";
import { useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import {
  PALETTE_RESULT_LIMIT, SEARCH_ALL_ROW_KEY, buildPaletteRows, moveActiveIndex,
} from "@/features/search/paletteRows";
import { departmentKey, type Paginated, type SearchHit } from "@/lib/types";

/** Long enough that a typed word is one request, short enough to feel live. */
export const PALETTE_DEBOUNCE_MS = 250;

/** A repeat of the same query inside a minute reuses the cached page; the
 * Route Handler caches for the same 60s, so the two layers agree. */
const PALETTE_STALE_TIME_MS = 60_000;

/** The navbar SearchBox carries the same accessible name, so the harness
 * addresses this input by id instead. */
export const PALETTE_INPUT_ID = "command-palette-input";

const LISTBOX_ID = "command-palette-listbox";

// The English request is unchanged; any other language names itself, because the route handler has no page.
async function fetchHits(query: string, locale: string): Promise<SearchHit[]> {
  const language = locale === routing.defaultLocale ? "" : `&locale=${locale}`;
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}${language}`);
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
  const t = useTranslations("search.client.palette");
  const tSearch = useTranslations("common.search");
  const tDepartments = useTranslations("common.departments");
  // TMDB's department is English in every language; one it adds later is shown as sent.
  const department = (value: string) => {
    const key = departmentKey(value);
    return key ? tDepartments(key) : value;
  };
  const [value, setValue] = useState("");
  const locale = useLocale();
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(value.trim()), PALETTE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);

  const { data, isError } = useQuery({
    queryKey: ["palette-search", debouncedQuery],
    queryFn: () => fetchHits(debouncedQuery, locale),
    enabled: debouncedQuery.length > 0,
    staleTime: PALETTE_STALE_TIME_MS,
    retry: false,
  });

  // An errored query renders no list, so it must have no rows either: a
  // leftover "Search all results" row would be an invisible active option.
  const rows = isError ? [] : buildPaletteRows(data ?? [], debouncedQuery);

  // Send the highlight back to the top whenever the row list itself changes.
  // Adjusting state during render (rather than in an effect) avoids an extra
  // render pass and the set-state-in-effect lint rule, matching SearchBox.tsx.
  const rowsKey = rows.map((row) => row.key).join("|");
  const [syncedRowsKey, setSyncedRowsKey] = useState(rowsKey);
  if (rowsKey !== syncedRowsKey) {
    setSyncedRowsKey(rowsKey);
    setActiveIndex(0);
  }

  const activeRow = rows[activeIndex];
  const activeOptionId = activeRow ? `${LISTBOX_ID}-${activeRow.key}` : undefined;

  // Keep the highlighted option on screen as the arrow keys move it through
  // the scrollable list. jsdom has no scrollIntoView, hence the guard.
  useEffect(() => {
    if (!activeOptionId) return;
    document.getElementById(activeOptionId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeOptionId]);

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
      // Rows lag the input by the debounce. If the typed text has moved on,
      // the rows belong to an older query, so search for what is typed now.
      const typed = value.trim();
      if (typed && typed !== debouncedQuery) {
        go(paths.search(typed));
        return;
      }
      if (activeRow) go(activeRow.href);
    }
  };

  const hitCount = rows.length > 0 ? rows.length - 1 : 0;
  let status = "";
  if (isError) status = t("unavailable");
  else if (data && debouncedQuery) status = t("count", { count: hitCount });

  return (
    <div className="flex w-full flex-col gap-2">
      <input
        autoFocus
        id={PALETTE_INPUT_ID}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
        dir="auto"
        placeholder={t("placeholder")}
        aria-label={tSearch("inputLabel")}
        role="combobox"
        aria-controls={LISTBOX_ID}
        aria-expanded={rows.length > 0}
        aria-autocomplete="list"
        aria-activedescendant={activeOptionId}
        className="h-11 w-full rounded-[8px] bg-surface-secondary px-3 text-base text-ink outline-none placeholder:text-ink-a40 focus:ring-1 focus:ring-ink/40 in-[.light]:focus:ring-2 in-[.light]:focus:ring-focus rtl:placeholder-shown:[direction:rtl]"
      />

      <div role="status" aria-live="polite" className={isError ? "py-8 text-center text-sm text-ink/60" : "sr-only"}>
        {status}
      </div>

      {!isError && rows.length > 0 && (
        <ul
          id={LISTBOX_ID}
          role="listbox"
          aria-label={t("results")}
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
                index === activeIndex ? "bg-ink/10" : ""
              }`}
            >
              <span className="relative h-12 w-8 shrink-0 overflow-hidden rounded-[4px] bg-surface-secondary">
                {row.imageUrl && (
                  <Image fill alt="" src={row.imageUrl} className="object-cover" />
                )}
              </span>
              {/* A hit's own direction on the truncating box, so a long English title loses its end, not its start. */}
              <span
                dir={row.key === SEARCH_ALL_ROW_KEY ? undefined : "auto"}
                className="min-w-0 flex-1 truncate text-sm text-ink/90"
              >
                {row.key === SEARCH_ALL_ROW_KEY
                  ? t.rich("searchAll", { query: row.title, q: (chunks) => <bdi>{chunks}</bdi> })
                  : row.title}
              </span>
              {row.subtitle && (
                <span className="shrink-0 text-xs text-ink-a50">
                  {row.kindLabel === "person" ? department(row.subtitle) : row.subtitle}
                </span>
              )}
              {row.kindLabel && (
                <span className="shrink-0 rounded-full border border-ink/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink-a50">
                  {t(`kind.${row.kindLabel}`)}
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
