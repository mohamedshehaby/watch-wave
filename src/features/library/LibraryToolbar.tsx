"use client";
import React, { useState } from "react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { Label, SearchField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { Filter, Option } from "@/features/media/DiscoverFilters";
import {
  FIND_MAX,
  LIBRARY_SORTS,
  RATED_SORTS,
  isFiltered,
  parseLibraryFind,
  type LibraryFind,
} from "@/lib/libraryFind";
import { cn } from "@/lib/utils";
import { libraryHref, type LibraryTarget } from "./libraryHref";

/**
 * Search, type and sort for /watchlist, /favorites and /lists/[id]. URL-driven like DiscoverFilters: the only
 * state is the text being typed, which goes to the URL on Enter. Every change lands on page 1.
 */
function LibraryToolbar({
  target,
  find,
  matches,
}: {
  target: LibraryTarget;
  find: LibraryFind;
  /** How many titles `find` matches; left out where the page words its own count ("On my services"). */
  matches?: number;
}) {
  const router = useRouter();
  const t = useTranslations("library.client.toolbar");
  const current = find.q ?? "";
  const [text, setText] = useState(current);
  // Follow a ?q= that changed elsewhere (Back, Reset) without an effect, as SearchBox does.
  const [synced, setSynced] = useState(current);
  if (current !== synced) {
    setSynced(current);
    setText(current);
  }

  const sorts = target.page === "watchlist" && target.tab === "rated" ? RATED_SORTS : LIBRARY_SORTS;
  // Back through the parser, so "any", "added" and a blank search leave the URL.
  const go = (patch: Record<string, string>) =>
    router.push(libraryHref(target, parseLibraryFind({ ...find, ...patch }, sorts)));

  const none = isFiltered(find) && matches === 0;
  const status = matches === undefined || !isFiltered(find) ? null : t("matches", { count: matches });
  const changed = isFiltered(find) || find.sort !== undefined;

  return (
    <div data-library-toolbar>
      <div className="flex flex-wrap items-end gap-3">
        <form
          role="search"
          aria-label={t("formLabel")}
          className="w-full sm:w-72"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() !== current) go({ q: text });
          }}
        >
          <SearchField
            fullWidth
            value={text}
            onChange={setText}
            maxLength={FIND_MAX}
            onClear={() => {
              if (current) go({ q: "" });
            }}
          >
            <Label>{t("fieldLabel")}</Label>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder={t("placeholder")} />
              {/* HeroUI names it "Close". */}
              <SearchField.ClearButton aria-label={t("clear")} />
            </SearchField.Group>
          </SearchField>
        </form>

        <Filter name="type" label={t("type")} value={find.type ?? "any"} onSelect={(type) => go({ type })}>
          <Option id="any">{t("types.any")}</Option>
          <Option id="movie">{t("types.movie")}</Option>
          <Option id="tv">{t("types.tv")}</Option>
        </Filter>

        <Filter name="sort" label={t("sort")} value={find.sort ?? "added"} onSelect={(sort) => go({ sort })}>
          {sorts.map((sort) => (
            <Option key={sort} id={sort}>
              {t(`sorts.${sort}`)}
            </Option>
          ))}
        </Filter>
      </div>

      <div
        className={cn(
          "flex flex-wrap text-white/60",
          none ? "justify-center py-16" : "text-sm",
          changed && !none && "mt-3",
        )}
      >
        {/* Always mounted: a live region only announces changes to itself. */}
        <p role="status" className={cn(status && "me-3")}>{status}</p>
        {changed && (
          <Link
            className="underline underline-offset-4 transition hover:text-white"
            href={libraryHref(target, {})}
          >
            {t("reset")}
          </Link>
        )}
      </div>
    </div>
  );
}

export default LibraryToolbar;
