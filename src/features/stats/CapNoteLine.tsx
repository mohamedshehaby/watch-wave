import React from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatCount, type CapNote } from "@/lib/stats";

/** "Based on your 200 most recent movies and 60 most recent series.", under a section a cap left titles out of. */
export default function CapNoteLine({ note }: { note: CapNote | null }) {
  const t = useTranslations("stats.capNote");
  const locale = useLocale();
  if (!note) return null;
  const { movies, shows } = note;
  const values = {
    movies: movies ?? 0,
    moviesFormatted: formatCount(movies ?? 0, locale),
    shows: shows ?? 0,
    showsFormatted: formatCount(shows ?? 0, locale),
  };
  const key = movies !== null && shows !== null ? "both" : movies !== null ? "movies" : "series";
  return <p className="text-sm text-muted">{t(key, values)}</p>;
}
