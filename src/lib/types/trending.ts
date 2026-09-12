/** Client-safe trending vocabulary: the toggle, the route and the TMDB
 * module all agree on these strings, and they are the literal path segments
 * `/trending/{type}/{window}` expects. */
export type TrendingType = "movie" | "tv" | "person";
export type TrendingWindow = "day" | "week";
/** The two types that map to MediaSummary rather than PersonSummary. */
export type TrendingMediaType = Exclude<TrendingType, "person">;

export const TRENDING_TYPES: readonly TrendingType[] = ["movie", "tv", "person"];
export const TRENDING_WINDOWS: readonly TrendingWindow[] = ["day", "week"];

export const TRENDING_TYPE_LABELS: Record<TrendingType, string> = {
  movie: "Movies",
  tv: "Series",
  person: "People",
};

export const TRENDING_WINDOW_LABELS: Record<TrendingWindow, string> = {
  day: "Today",
  week: "This week",
};

export const DEFAULT_TRENDING_TYPE: TrendingType = "movie";
export const DEFAULT_TRENDING_WINDOW: TrendingWindow = "day";

export function isTrendingType(value: string | undefined): value is TrendingType {
  return TRENDING_TYPES.includes(value as TrendingType);
}

export function isTrendingWindow(value: string | undefined): value is TrendingWindow {
  return TRENDING_WINDOWS.includes(value as TrendingWindow);
}
