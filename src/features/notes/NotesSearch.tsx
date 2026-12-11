"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { Button, SearchField } from "@heroui/react";
import { paths } from "@/app/paths";
import { NOTES_QUERY_MAX } from "@/lib/notes";

/** The /notes search box. `q` is the search the page is showing; submitting or clearing goes to page 1. */
export default function NotesSearch({ q }: { q: string }) {
  const router = useRouter();
  const [value, setValue] = useState(q);
  // Follow the URL on Back/Forward (the SearchBox pattern) without remounting, which would drop focus.
  const [synced, setSynced] = useState(q);
  if (q !== synced) {
    setSynced(q);
    setValue(q);
  }

  return (
    <form
      className="flex max-w-md items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(paths.notes({ q: value.trim() }));
      }}
      role="search"
    >
      <SearchField
        aria-label="Search your notes"
        className="min-w-0 flex-1"
        maxLength={NOTES_QUERY_MAX}
        onChange={setValue}
        onClear={() => {
          if (q) router.push(paths.notes());
        }}
        value={value}
      >
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder="Search titles and notes" />
          <SearchField.ClearButton aria-label="Clear search" />
        </SearchField.Group>
      </SearchField>
      <Button type="submit" variant="secondary">
        Search
      </Button>
    </form>
  );
}
