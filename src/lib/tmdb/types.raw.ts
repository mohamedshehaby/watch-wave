export interface RawGenre {
  id: number;
  name: string;
}
export interface RawGenreList {
  genres: RawGenre[];
}

export interface RawPaginated<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export interface RawMovieSummary {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  vote_average: number;
  genre_ids: number[];
}

export interface RawTvSummary {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date?: string;
  vote_average: number;
  genre_ids: number[];
}

export interface RawProductionCompany {
  id: number;
  name: string;
  origin_country: string;
  logo_path: string | null;
}

export interface RawMovieDetails extends Omit<RawMovieSummary, "genre_ids"> {
  vote_count?: number;
  genres: RawGenre[];
  original_title: string;
  homepage: string | null;
  production_companies: RawProductionCompany[];
  runtime: number | null;
  tagline: string | null;
  belongs_to_collection?: { id: number; name: string } | null;
}

export interface RawSeason {
  id: number;
  name: string;
  overview: string;
  season_number: number;
  episode_count: number;
  air_date: string | null;
  poster_path: string | null;
}

export interface RawTvDetails extends Omit<RawTvSummary, "genre_ids"> {
  vote_count?: number;
  genres: RawGenre[];
  original_name: string;
  homepage: string | null;
  production_companies: RawProductionCompany[];
  seasons: RawSeason[];
  status: string;
  last_episode_to_air: RawEpisode | null;
  next_episode_to_air: RawEpisode | null;
  number_of_episodes: number;
  number_of_seasons: number;
  episode_run_time: number[];
  tagline: string | null;
}

export interface RawVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
  published_at: string;
}
export interface RawVideoList {
  id: number;
  results: RawVideo[];
}

export interface RawCastMember {
  id: number;
  name: string;
  character?: string | null;
  profile_path: string | null;
  order: number;
}

export interface RawCredits {
  id: number;
  cast: RawCastMember[];
}

export interface RawPerson {
  id: number;
  name: string;
  biography: string;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  profile_path: string | null;
  known_for_department: string | null;
}

/**
 * One entry of /person/{id}/combined_credits.cast or .crew. Movie and TV entries share a shape but use
 * different field names; cast entries carry `character`, crew entries `job` and `department`.
 */
export interface RawCombinedCredit {
  id: number;
  adult?: boolean;
  media_type: "movie" | "tv";
  title?: string;
  name?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average: number;
  genre_ids: number[];
  character?: string | null;
  job?: string;
  department?: string;
}

export interface RawCombinedCredits {
  id: number;
  cast: RawCombinedCredit[];
  crew: RawCombinedCredit[];
}

/** One entry of /tv/{id}/season/{n}.episodes, and the base of a single-episode response. */
export interface RawEpisode {
  id: number;
  name: string;
  overview: string;
  episode_number: number;
  season_number: number;
  air_date: string | null;
  runtime: number | null;
  still_path: string | null;
  vote_average: number;
}

/** GET /tv/{id}/season/{n}. Note: no episode_count field — derive it from episodes.length. */
export interface RawSeasonDetails {
  id: number;
  name: string;
  overview: string;
  season_number: number;
  air_date: string | null;
  poster_path: string | null;
  episodes: RawEpisode[];
}

/** GET /tv/{id}/season/{n}/episode/{e}. guest_stars share RawCastMember's shape plus extra fields we ignore. */
export interface RawEpisodeDetails extends RawEpisode {
  guest_stars?: RawCastMember[];
}

// --- detail-enrichment ---

export interface RawWatchProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority: number;
}

/** One region entry of /{movie|tv}/{id}/watch/providers.results, e.g. results.US. */
export interface RawWatchProviderRegion {
  link: string;
  flatrate?: RawWatchProvider[];
  free?: RawWatchProvider[];
  ads?: RawWatchProvider[];
  rent?: RawWatchProvider[];
  buy?: RawWatchProvider[];
}

export interface RawWatchProviderResponse {
  id: number;
  results: Record<string, RawWatchProviderRegion>;
}

/** GET /watch/providers/regions: the countries TMDB has watch data for. */
export interface RawProviderRegions {
  results: { iso_3166_1: string; english_name: string; native_name: string }[];
}

/** GET /watch/providers/{movie|tv}?watch_region=XX: that country's providers. */
export interface RawProviderList {
  results: (RawWatchProvider & { display_priorities?: Record<string, number> })[];
}

export interface RawReviewAuthorDetails {
  name: string;
  username: string;
  avatar_path: string | null;
  rating: number | null;
}

/** One entry of /{movie|tv}/{id}/reviews.results. */
export interface RawReview {
  id: string;
  author: string;
  author_details: RawReviewAuthorDetails;
  content: string;
  created_at: string;
  updated_at: string;
  url: string;
}

export interface RawReviewList {
  id: number;
  page: number;
  results: RawReview[];
  total_pages: number;
  total_results: number;
}

/** GET /collection/{id}. `parts` share RawMovieSummary's shape (title, poster_path, etc.); extra fields TMDB includes there are ignored. */
export interface RawCollection {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  parts: RawMovieSummary[];
}

// --- search ---

/** One entry of /search/multi.results.known_for (person hits only). */
export interface RawKnownFor {
  media_type: "movie" | "tv";
  title?: string;
  name?: string;
}

/**
 * One entry of /search/multi.results. TMDB merges movie, tv and person shapes
 * into a single object distinguished by media_type; every field beyond id and
 * media_type is therefore optional here, even ones a given kind always sends,
 * because a differently-typed sibling entry in the same results array never
 * sends it. mapSearchHit narrows per media_type and drops anything else.
 */
export interface RawSearchMultiResult {
  id: number;
  media_type: string;
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
  profile_path?: string | null;
  known_for_department?: string | null;
  known_for?: RawKnownFor[];
}

// --- A: discovery ---

/**
 * One entry of /trending/person/{window}.results. Same person fields
 * /search/multi returns, minus the media/person union — trending person
 * pages only ever contain people, so the fields are typed as optional only
 * where TMDB genuinely omits them.
 */
export interface RawTrendingPerson {
  id: number;
  name: string;
  profile_path?: string | null;
  known_for_department?: string | null;
  known_for?: RawKnownFor[];
}

// --- B: search palette and people ---

/**
 * One entry of /person/popular.results. This is the same person shape
 * /search/multi returns, minus `media_type` — the endpoint is person-only, so
 * TMDB does not tag the rows.
 */
export interface RawPersonSummary {
  id: number;
  name: string;
  profile_path: string | null;
  known_for_department?: string | null;
  known_for?: RawKnownFor[];
}

/** One entry of /{movie,tv}/{id}/credits.crew. */
export interface RawCrewMember {
  id: number;
  name: string;
  job: string;
  department: string;
  credit_id: string;
  profile_path: string | null;
}

/**
 * /movie/{id}/credits including the `crew` array that `RawCredits` omits.
 * Declared as an extension rather than a field added to `RawCredits` so the
 * existing cast-only consumers (and the parallel sub-project branches) keep
 * compiling against the narrower shape untouched.
 */
export interface RawCreditsWithCrew extends RawCredits {
  crew: RawCrewMember[];
}

/** One entry of /tv/{id}.created_by. TMDB sends no `job` here — the mapper
 * supplies the literal CREATOR_JOB so creators and movie crew share one type. */
export interface RawCreatedBy {
  id: number;
  credit_id: string;
  name: string;
  gender: number | null;
  profile_path: string | null;
}

/** One entry of /tv/{id}.networks. */

// --- C: detail depth ---

export interface RawKeyword {
  id: number;
  name: string;
}

/** GET /movie/{id}/keywords — movies nest the list under `keywords`. */
export interface RawMovieKeywords {
  id: number;
  keywords: RawKeyword[];
}

/** GET /tv/{id}/keywords — tv nests the same list under `results` instead. */
export interface RawTvKeywords {
  id: number;
  results: RawKeyword[];
}

/**
 * GET /{movie,tv,person}/{id}/external_ids. Every id is optional: TMDB omits or
 * nulls the services a given kind does not carry, and sends "" (not null) for
 * some person services, so the mapper treats empty strings as absent too.
 * Fields this app does not link to (wikidata, tvdb, freebase, tiktok, youtube)
 * are intentionally not declared.
 */
export interface RawExternalIds {
  id: number;
  imdb_id?: string | null;
  facebook_id?: string | null;
  instagram_id?: string | null;
  twitter_id?: string | null;
}

/** One entry of /{movie,tv}/{id}/images.{backdrops,posters} and of an episode's `stills`. */
export interface RawImage {
  file_path: string;
  width: number;
  height: number;
  aspect_ratio: number;
  vote_average: number;
  vote_count: number;
}

export interface RawImageList {
  id: number;
  backdrops: RawImage[];
  posters: RawImage[];
}

/** GET /tv/{id}/season/{n}/episode/{e}/images — episodes return `stills`, not backdrops/posters. */
export interface RawEpisodeImageList {
  id: number;
  stills: RawImage[];
}

/** GET /network/{id}. */
export interface RawNetwork {
  id: number;
  name: string;
  logo_path: string | null;
  origin_country: string;
}

/** /tv/{id} plus the two arrays this sub-project starts mapping. Same
 * extension-not-mutation reasoning as RawCreditsWithCrew. */
export interface RawTvDetailsWithCredits extends RawTvDetails {
  created_by: RawCreatedBy[];
  networks: RawNetwork[];

  headquarters: string;
  homepage: string;
}

/** One entry of /movie/{id}/release_dates.results[].release_dates. `type` 3 is theatrical. */
export interface RawReleaseDate {
  certification: string;
  release_date: string;
  type: number;
}

export interface RawReleaseDateRegion {
  iso_3166_1: string;
  release_dates: RawReleaseDate[];
}

export interface RawReleaseDates {
  id: number;
  results: RawReleaseDateRegion[];
}

/** One entry of /tv/{id}/content_ratings.results. */
export interface RawContentRating {
  iso_3166_1: string;
  rating: string;
}

export interface RawContentRatings {
  id: number;
  results: RawContentRating[];
}

/** The fields import matching reads from a /search/movie result or a /find movie_results entry. */
export interface RawMovieResult {
  id: number;
  title?: string;
  original_title?: string;
  poster_path?: string | null;
  release_date?: string;
  vote_count?: number;
}

/** The fields import matching reads from a /find tv_results entry. */
export interface RawTvResult {
  id: number;
  name?: string;
  original_name?: string;
  poster_path?: string | null;
  first_air_date?: string;
  vote_count?: number;
}

/** GET /find/{imdb_id}?external_source=imdb_id; the person and season arrays are not read. */
export interface RawFindResponse {
  movie_results?: RawMovieResult[];
  tv_results?: RawTvResult[];
  tv_episode_results?: unknown[];
}
