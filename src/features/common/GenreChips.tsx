import React from "react";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { genreIdByName, getMovieGenres, getTvGenres } from "@/lib/tmdb/genres";
import type { Genre, MediaType } from "@/lib/types";

const CHIP_CLASSES =
  "rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/70 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white/90";

export interface GenreChipLink {
  name: string;
  href: string | null;
}

/** Pure so the id-resolution and href-building can be unit-tested without a fetch. */
export function resolveGenreChips(
  names: string[],
  mediaType: MediaType,
  genres: Genre[],
): GenreChipLink[] {
  return names.map((name) => {
    const id = genreIdByName(name, genres);
    return {
      name,
      href: id === undefined ? null : mediaType === "movie" ? paths.movieGenre(id) : paths.seriesGenre(id),
    };
  });
}

async function GenreChips({ mediaType, names }: { mediaType: MediaType; names: string[] }) {
  if (names.length === 0) return null;

  const genres = await (mediaType === "movie" ? getMovieGenres() : getTvGenres()).catch(
    (e: unknown) => {
      console.warn(`genre list unavailable for ${mediaType}`, e);
      return [] as Genre[];
    },
  );

  return (
    <ul className="flex flex-wrap gap-2">
      {resolveGenreChips(names, mediaType, genres).map(({ name, href }) => (
        <li key={name}>
          {href ? (
            <Link href={href} className={CHIP_CLASSES}>
              {name}
            </Link>
          ) : (
            <span className={CHIP_CLASSES}>{name}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export default GenreChips;
