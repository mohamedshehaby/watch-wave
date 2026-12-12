import { tmdbLanguage } from "@/i18n/format";
import type { Locale } from "@/i18n/routing";
import { tmdbFetch, tmdbFetchFilled } from "./client";
import { genreNames, getMovieGenreMap, getTvGenreMap, type GenreMap } from "./genres";
import { mapKnownFor } from "./search";
import type {
  RawCombinedCredit, RawCombinedCredits, RawPaginated, RawPerson, RawPersonSummary,
} from "./types.raw";
import type { Filmography, FilmographyCredit, Paginated, Person, PersonCredit, PersonSummary } from "@/lib/types";

export function mapPerson(raw: RawPerson): Person {
  return {
    id: raw.id,
    name: raw.name,
    biography: raw.biography ?? "",
    birthday: raw.birthday,
    deathday: raw.deathday,
    placeOfBirth: raw.place_of_birth,
    profilePath: raw.profile_path,
    knownForDepartment: raw.known_for_department,
  };
}

function mapCredit(raw: RawCombinedCredit, movieGenres: GenreMap, tvGenres: GenreMap): FilmographyCredit {
  const isMovie = raw.media_type === "movie";
  return {
    mediaType: raw.media_type,
    id: raw.id,
    title: (isMovie ? raw.title : raw.name) ?? "",
    overview: raw.overview,
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: (isMovie ? raw.release_date : raw.first_air_date) ?? "",
    rating: raw.vote_average,
    genres: genreNames(raw.genre_ids ?? [], isMovie ? movieGenres : tvGenres),
    character: raw.character ?? null,
  };
}

function byDateDesc(a: FilmographyCredit, b: FilmographyCredit) {
  if (!a.releaseDate && !b.releaseDate) return 0;
  if (!a.releaseDate) return 1;
  if (!b.releaseDate) return -1;
  return b.releaseDate.localeCompare(a.releaseDate);
}

export function mapFilmography(raw: RawCombinedCredits, movieGenres: GenreMap, tvGenres: GenreMap): Filmography {
  const byKey = new Map<string, FilmographyCredit>();
  for (const entry of raw.cast) {
    const key = `${entry.media_type}-${entry.id}`;
    const mapped = mapCredit(entry, movieGenres, tvGenres);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, mapped);
    } else {
      const parts = existing.character ? existing.character.split(" / ") : [];
      if (mapped.character && !parts.includes(mapped.character)) {
        existing.character = [...parts, mapped.character].join(" / ");
      }
    }
  }
  const all = Array.from(byKey.values()).sort(byDateDesc);
  return {
    movies: all.filter((c) => c.mediaType === "movie"),
    series: all.filter((c) => c.mediaType === "tv"),
  };
}

function mapPersonCredit(raw: RawCombinedCredit) {
  const isMovie = raw.media_type === "movie";
  return {
    mediaType: raw.media_type,
    id: raw.id,
    title: (isMovie ? raw.title : raw.name) ?? "",
    posterPath: raw.poster_path,
    date: (isMovie ? raw.release_date : raw.first_air_date) ?? "",
    genreIds: raw.genre_ids ?? [],
    adult: raw.adult === true,
  };
}

/** Every cast and crew entry, flat and in TMDB's order: no dedupe, no genre names (the follow feed's input). */
export function mapPersonCredits(raw: RawCombinedCredits): PersonCredit[] {
  return [
    ...raw.cast.map((c): PersonCredit => ({ kind: "cast", ...mapPersonCredit(c), character: c.character ?? "" })),
    ...(raw.crew ?? []).map((c): PersonCredit => ({
      kind: "crew", ...mapPersonCredit(c), job: c.job ?? "", department: c.department ?? "",
    })),
  ];
}

export async function getPerson(id: string | number): Promise<Person> {
  return mapPerson(await tmdbFetchFilled<RawPerson>(`/person/${id}`, ["biography"]));
}

export async function getPersonFilmography(id: string | number): Promise<Filmography> {
  const [movieGenres, tvGenres, raw] = await Promise.all([
    getMovieGenreMap(),
    getTvGenreMap(),
    tmdbFetch<RawCombinedCredits>(`/person/${id}/combined_credits`),
  ]);
  return mapFilmography(raw, movieGenres, tvGenres);
}

/** The same request as getPersonFilmography, so the person page and the follow feed share one cache entry. */
export async function getPersonCredits(id: string | number): Promise<PersonCredit[]> {
  return mapPersonCredits(await tmdbFetch<RawCombinedCredits>(`/person/${id}/combined_credits`));
}

/** Titles and posters from `localized` (the same person's credits in the page's language); a blank title keeps the English one. */
export function localizeCredits(credits: PersonCredit[], localized: PersonCredit[]): PersonCredit[] {
  const shown = new Map(localized.map((c) => [`${c.mediaType}:${c.id}`, c]));
  return credits.map((credit) => {
    const local = shown.get(`${credit.mediaType}:${credit.id}`);
    return local?.title.trim() ? { ...credit, title: local.title, posterPath: local.posterPath ?? credit.posterPath } : credit;
  });
}

/**
 * The follow feed's input. The rules in `src/lib/follows.ts` match TMDB's English (character names such
 * as "Self", jobs, departments, and the person's own name as a character), so the credits and the name
 * are always read in English, in one request; a non-English page adds the localized credits (the person
 * page's own request, so its cache entry) for the titles and posters only. If that second request fails
 * the feed keeps the English titles.
 */
export async function getFollowCredits(
  id: string | number,
  locale: Locale = "en",
): Promise<{ name: string; credits: PersonCredit[] }> {
  // ponytail: in English this no longer shares the person page's combined_credits cache entry (the
  // English name is needed too); split into two shared requests if TMDB volume on /following matters.
  const [english, localized] = await Promise.all([
    tmdbFetch<RawPerson & { combined_credits: RawCombinedCredits }>(`/person/${id}`, {
      language: "en-US", append_to_response: "combined_credits",
    }),
    locale === "en"
      ? null
      : tmdbFetch<RawCombinedCredits>(`/person/${id}/combined_credits`, { language: tmdbLanguage(locale) }).catch(
          (e: unknown) => {
            console.warn(`localized credits unavailable for person ${id}`, e);
            return null;
          },
        ),
  ]);
  const credits = mapPersonCredits(english.combined_credits);
  return { name: english.name, credits: localized ? localizeCredits(credits, mapPersonCredits(localized)) : credits };
}

/** One /person/popular row as the card-level `PersonSummary` the UI renders.
 * Identical output to the person arm of `mapSearchHit`, which is why it shares
 * `mapKnownFor`: a person must look the same in the palette and on /people. */
export function mapPersonSummary(raw: RawPersonSummary): PersonSummary {
  return {
    id: raw.id,
    name: raw.name,
    profilePath: raw.profile_path,
    knownForDepartment: raw.known_for_department ?? null,
    knownFor: mapKnownFor(raw.known_for),
  };
}

export async function getPopularPeople(page = 1): Promise<Paginated<PersonSummary>> {
  const raw = await tmdbFetch<RawPaginated<RawPersonSummary>>("/person/popular", { page });
  return {
    items: raw.results.map(mapPersonSummary),
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
  };
}
