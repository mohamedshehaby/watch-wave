import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/actions/favorites", () => ({ toggleFavorite: async () => ({ error: "unauthenticated" }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => vi.fn() }));
// The sign-in dialog's code cannot be fetched (a flaky network).
vi.mock("@/features/auth/AuthModal", () => {
  throw new Error("Loading chunk failed");
});

import FavoriteButton from "@/features/favorites/FavoriteButton";

afterEach(() => vi.unstubAllGlobals());

it("a sign-in dialog that cannot be loaded becomes a full load of the sign-in page, not an error page", async () => {
  const assign = vi.fn();
  vi.stubGlobal("location", { assign });
  document.documentElement.lang = "ar";
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FavoriteButton mediaType="movie" tmdbId={1} title="A" posterPath={null} initialIsFavorite={false} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith("/ar/auth"));
  // Still the page, with its heart.
  expect(screen.getByRole("button", { name: "Add to favorites" })).toBeInTheDocument();
  document.documentElement.lang = "";
});
