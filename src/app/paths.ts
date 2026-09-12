type Id = string | number;

const withPage = (base: string, page?: number) =>
  page && page > 1 ? `${base}${base.includes("?") ? "&" : "?"}page=${page}` : base;

export const paths = {
  home: () => "/",
  auth: () => "/auth",
  profiles: () => "/profiles",
  favorites: () => "/favorites",
  movies: (list?: string) => (list ? `/movies?list=${list}` : "/movies"),
  series: (list?: string) => (list ? `/series?list=${list}` : "/series"),
  movieDetails: (id: Id) => `/movies/${id}`,
  seriesDetails: (id: Id) => `/series/${id}`,
  season: (seriesId: Id, seasonNumber: number) =>
    `/series/${seriesId}/season/${seasonNumber}`,
  episode: (seriesId: Id, seasonNumber: number, episodeNumber: number) =>
    `/series/${seriesId}/season/${seasonNumber}/episode/${episodeNumber}`,
  person: (id: Id) => `/people/${id}`,
  search: (query: string, page?: number) =>
    withPage(`/search?q=${encodeURIComponent(query)}`, page),
  movieGenre: (genreId: Id, page?: number) =>
    withPage(`/movies/genre/${genreId}`, page),
  seriesGenre: (genreId: Id, page?: number) =>
    withPage(`/series/genre/${genreId}`, page),
  // `type` is omitted when it is the route's default ("movie") so the canonical
  // keyword URL stays /keywords/<id>.
  keyword: (id: Id, opts: { type?: "movie" | "tv"; page?: number } = {}) =>
    withPage(
      opts.type === "tv" ? `/keywords/${id}?type=tv` : `/keywords/${id}`,
      opts.page,
    ),
  network: (id: Id, page?: number) => withPage(`/networks/${id}`, page),
};
