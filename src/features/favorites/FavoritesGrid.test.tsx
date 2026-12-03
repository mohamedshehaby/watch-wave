import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Favorite } from "@prisma/client";
import FavoritesGrid from "@/features/favorites/FavoritesGrid";
import type { MediaSummary } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("@/lib/actions/favorites", () => ({ toggleFavorite: vi.fn(), getFavoriteKeys: vi.fn() }));
vi.mock("@/features/auth/AuthModal", () => ({ default: () => null }));

const getMovieDetails = vi.fn();
const getTvShowDetails = vi.fn();
vi.mock("@/lib/tmdb/movies", () => ({ getMovieDetails: (id: number) => getMovieDetails(id) }));
vi.mock("@/lib/tmdb/series", () => ({ getTvShowDetails: (id: number) => getTvShowDetails(id) }));

const summary = (mediaType: "movie" | "tv", id: number, title: string): MediaSummary => ({
  mediaType, id, title, overview: "", posterPath: null, backdropPath: null,
  releaseDate: "2024-05-01", rating: 7, genres: [],
});
const fav = (mediaType: "movie" | "tv", tmdbId: number) => ({ mediaType, tmdbId }) as Favorite;

afterEach(() => vi.clearAllMocks());

describe("FavoritesGrid", () => {
  it("passes each card its rating from ratingMap", async () => {
    getTvShowDetails.mockResolvedValue(summary("tv", 51025, "Show"));
    getMovieDetails.mockResolvedValue(summary("movie", 969681, "Movie"));
    const ui = await FavoritesGrid({
      favorites: [fav("tv", 51025), fav("movie", 969681)],
      ratingMap: { "movie:969681": 7 },
    });
    render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
    expect(screen.getAllByRole("img", { name: /^Your rating/ })).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Your rating: 7 out of 10" })).toBeInTheDocument();
  });
});
