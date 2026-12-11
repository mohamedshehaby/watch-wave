"use client";
import React, { useState } from "react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { Label, SearchField } from "@heroui/react";
import { Filter, Option } from "@/features/media/DiscoverFilters";
import {
  FIND_MAX,
  LIBRARY_SORTS,
  RATED_SORTS,
  isFiltered,
  parseLibraryFind,
  type LibraryFind,
  type LibrarySort,
} from "@/lib/libraryFind";
import { cn } from "@/lib/utils";
import { libraryHref, type LibraryTarget } from "./libraryHref";

const SORT_LABELS: Record<LibrarySort, string> = {
  added: "Newest first",
  oldest: "Oldest first",
  title: "Title A to Z",
  rating: "Highest rated",
  "rating-asc": "Lowest rated",
};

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
  const found = matches === 1 ? "1 title matches." : `${matches} titles match.`;
  const status = matches === undefined || !isFiltered(find) ? null : none ? "No titles match." : found;
  const changed = isFiltered(find) || find.sort !== undefined;

  return (
    <div data-library-toolbar>
      <div className="flex flex-wrap items-end gap-3">
        <form
          role="search"
          aria-label="Search these titles"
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
            <Label>Search titles</Label>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Title, then Enter" />
              {/* HeroUI names it "Close". */}
              <SearchField.ClearButton aria-label="Clear search" />
            </SearchField.Group>
          </SearchField>
        </form>

        <Filter name="type" label="Type" value={find.type ?? "any"} onSelect={(type) => go({ type })}>
          <Option id="any">All titles</Option>
          <Option id="movie">Movies</Option>
          <Option id="tv">Series</Option>
        </Filter>

        <Filter name="sort" label="Sort" value={find.sort ?? "added"} onSelect={(sort) => go({ sort })}>
          {sorts.map((sort) => (
            <Option key={sort} id={sort}>
              {SORT_LABELS[sort]}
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
        <p role="status" className={cn(status && "mr-3")}>{status}</p>
        {changed && (
          <Link
            className="underline underline-offset-4 transition hover:text-white"
            href={libraryHref(target, {})}
          >
            Reset filters
          </Link>
        )}
      </div>
    </div>
  );
}

export default LibraryToolbar;
