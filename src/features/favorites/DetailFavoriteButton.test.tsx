import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { useCurrentUser, isFavorite } = vi.hoisted(() => ({ useCurrentUser: vi.fn(), isFavorite: vi.fn() }));

vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser }));
vi.mock("@/lib/actions/favorites", () => ({ isFavorite, toggleFavorite: vi.fn() }));
vi.mock("@/features/auth/AuthModal", () => ({ default: () => null }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import DetailFavoriteButton from "@/features/favorites/DetailFavoriteButton";

function renderButton() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DetailFavoriteButton mediaType="movie" tmdbId={13} title="Forrest Gump" posterPath={null} />
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.resetAllMocks());

describe("DetailFavoriteButton", () => {
  it("signed out: the empty heart, and no read (the cached page is the same for everyone)", () => {
    useCurrentUser.mockReturnValue({ user: null });
    renderButton();
    expect(screen.getByRole("button", { name: "Add to favorites" })).toBeInTheDocument();
    expect(isFavorite).not.toHaveBeenCalled();
  });

  it("signed in: starts as the empty heart, then shows the user's own state", async () => {
    useCurrentUser.mockReturnValue({ user: { id: "u1" } });
    isFavorite.mockResolvedValue(true);
    renderButton();
    expect(screen.getByRole("button", { name: "Add to favorites" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Remove from favorites" })).toBeInTheDocument();
    expect(isFavorite).toHaveBeenCalledWith("movie", 13);
  });
});
