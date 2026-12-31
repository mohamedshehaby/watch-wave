import type { LibraryFind } from "@/lib/libraryFind";
import {
  DEFAULT_DISCOVER_QUERY,
  type DiscoverQuery,
  type TrendingType,
  type TrendingWindow,
  type WatchlistTab,
} from "@/lib/types";
import type { PickQuery } from "@/lib/pick";

type Id = string | number;

const withPage = (base: string, page?: number) =>
  page && page > 1 ? `${base}${base.includes("?") ? "&" : "?"}page=${page}` : base;

/**
 * Serialises a DiscoverQuery in a fixed key order (sort, year, rating, lang,
 * status, services, page) so hrefs are stable and testable. The default sort and page 1
 * are omitted, which is what makes the filter row's "Reset" produce the bare
 * `/movies/genre/28`.
 */
const discoverQuery = (query?: DiscoverQuery) => {
  const params = new URLSearchParams();
  if (query?.sort && query.sort !== DEFAULT_DISCOVER_QUERY.sort) params.set("sort", query.sort);
  if (query?.year) params.set("year", String(query.year));
  if (query?.minRating) params.set("rating", String(query.minRating));
  if (query?.language) params.set("lang", query.language);
  if (query?.status) params.set("status", query.status);
  if (query?.services) params.set("services", query.services);
  if (query?.page && query.page > 1) params.set("page", String(query.page));
  return params.toString();
};

/** q, type, sort: the order every library page's URL uses. `added`, the default sort, is never in a LibraryFind. */
const setFind = (params: URLSearchParams, { q, type, sort }: LibraryFind) => {
  if (q) params.set("q", q);
  if (type) params.set("type", type);
  if (sort) params.set("sort", sort);
  return params;
};

const withQuery = (base: string, search: string) => (search ? `${base}?${search}` : base);

export const paths = {
  home: () => "/",
  privacy: () => "/privacy",
  terms: () => "/terms",
  auth: () => "/auth",
  forgotPassword: () => "/auth/forgot",
  resetPassword: (token: string) => `/auth/reset?token=${encodeURIComponent(token)}`,
  verifyEmail: (token: string) => `/auth/verify?token=${encodeURIComponent(token)}`,
  profiles: (section?: "where-to-watch" | "preferences" | "public-profile" | "security") => (section ? `/profiles#${section}` : "/profiles"),
  // Onboarding after sign-up: signed-in only, skippable.
  welcome: () => "/welcome",
  // The new-episode email's signed link (src/lib/unsubscribeLink.ts); works signed out.
  unsubscribe: (userId: string, signature: string) =>
    `/unsubscribe?u=${encodeURIComponent(userId)}&s=${encodeURIComponent(signature)}`,
  favorites: (find: LibraryFind = {}) =>
    withQuery("/favorites", setFind(new URLSearchParams(), find).toString()),
  upcoming: () => "/upcoming",
  following: () => "/following",
  notes: (opts: { q?: string; page?: number } = {}) =>
    withPage(opts.q ? `/notes?q=${encodeURIComponent(opts.q)}` : "/notes", opts.page),
  movies: (list?: string) => (list ? `/movies?list=${list}` : "/movies"),
  series: (list?: string) => (list ? `/series?list=${list}` : "/series"),
  movieDetails: (id: Id) => `/movies/${id}`,
  seriesDetails: (id: Id) => `/series/${id}`,
  season: (seriesId: Id, seasonNumber: number) =>
    `/series/${seriesId}/season/${seasonNumber}`,
  episode: (seriesId: Id, seasonNumber: number, episodeNumber: number) =>
    `/series/${seriesId}/season/${seasonNumber}/episode/${episodeNumber}`,
  person: (id: Id) => `/people/${id}`,
  // No query: the bare page.
  search: (query?: string, page?: number) =>
    withPage(query ? `/search?q=${encodeURIComponent(query)}` : "/search", page),
  movieGenre: (genreId: Id, query?: DiscoverQuery) =>
    withQuery(`/movies/genre/${genreId}`, discoverQuery(query)),
  seriesGenre: (genreId: Id, query?: DiscoverQuery) =>
    withQuery(`/series/genre/${genreId}`, discoverQuery(query)),
  trending: (query?: { type?: TrendingType; window?: TrendingWindow; page?: number }) => {
    const params = new URLSearchParams();
    if (query?.type) params.set("type", query.type);
    if (query?.window) params.set("window", query.window);
    if (query?.page && query.page > 1) params.set("page", String(query.page));
    return withQuery("/trending", params.toString());
  },
  people: (page?: number) => withPage("/people", page),
  watchlist: (tab?: WatchlistTab, page?: number, opts: { services?: "mine" } & LibraryFind = {}) => {
    const params = new URLSearchParams();
    if (tab && tab !== "watchlist") params.set("tab", tab);
    if (opts.services) params.set("services", opts.services);
    setFind(params, opts);
    if (page && page > 1) params.set("page", String(page));
    return withQuery("/watchlist", params.toString());
  },
  pick: (query: PickQuery = {}) => {
    const params = new URLSearchParams();
    if (query.type) params.set("type", query.type);
    if (query.time) params.set("time", String(query.time));
    if (query.genre) params.set("genre", query.genre);
    if (query.services) params.set("services", query.services);
    return withQuery("/pick", params.toString());
  },
  // `type` is omitted when it is the route's default ("movie") so the canonical
  // keyword URL stays /keywords/<id>.
  keyword: (id: Id, opts: { type?: "movie" | "tv"; page?: number } = {}) =>
    withPage(
      opts.type === "tv" ? `/keywords/${id}?type=tv` : `/keywords/${id}`,
      opts.page,
    ),
  network: (id: Id, page?: number) => withPage(`/networks/${id}`, page),
  lists: () => "/lists",
  list: (id: string, page?: number, find: LibraryFind = {}) =>
    withPage(withQuery(`/lists/${id}`, setFind(new URLSearchParams(), find).toString()), page),
  // A list's public, read-only link; short because it goes in chat messages.
  sharedList: (token: string, page?: number) => withPage(`/l/${token}`, page),
  // A user's opt-in public profile; short for the same reason.
  publicProfile: (token: string) => `/u/${token}`,
  // No year = the route's default (all time).
  history: (opts: { year?: number; page?: number } = {}) =>
    withPage(opts.year ? `/history?year=${opts.year}` : "/history", opts.page),
  /** A user's private calendar feed (a route handler, not a page). */
  calendarFeed: (token: string) => `/cal/${token}`,
  // No year = the route's default (the current year).
  stats: (year?: number | "all") => (year === undefined ? "/stats" : `/stats?year=${year}`),
  importLibrary: () => "/import",
  // A JSON download that ExportButton fetches; never a link, which would be prefetched.
  exportLibrary: () => "/api/export",
  // Tuner (live TV): static files in public/tuner, outside the locale segment, so a plain anchor or a full
  // load, never Link. The trailing slash is the scope of its service worker.
  tuner: () => "/tuner/",
};
