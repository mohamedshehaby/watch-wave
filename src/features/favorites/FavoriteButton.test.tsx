import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FavoriteButton from "@/features/favorites/FavoriteButton";
import { toggleFavorite } from "@/lib/actions/favorites";

vi.mock("@/lib/actions/favorites", () => ({ toggleFavorite: vi.fn() }));
vi.mock("@/features/auth/AuthModal", () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-testid="auth-modal" /> : null),
}));

const mockToggle = vi.mocked(toggleFavorite);

function renderButton(overrides: Partial<React.ComponentProps<typeof FavoriteButton>> = {}) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <FavoriteButton
        mediaType="movie"
        tmdbId={969681}
        title="Test Movie"
        posterPath={null}
        initialIsFavorite={false}
        {...overrides}
      />
    </QueryClientProvider>,
  );
}

describe("FavoriteButton", () => {
  it("renders the initial state with correct aria attributes", () => {
    renderButton();
    expect(screen.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reflects an initial favorite as pressed", () => {
    renderButton({ initialIsFavorite: true });
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toHaveAttribute("aria-pressed", "true");
  });

  it("optimistically toggles on click and confirms on success", async () => {
    mockToggle.mockResolvedValue({ isFavorite: true });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(mockToggle).toHaveBeenCalledWith({
        mediaType: "movie", tmdbId: 969681, title: "Test Movie", posterPath: null,
      }),
    );
  });

  it("rolls back and opens the auth modal when unauthenticated", async () => {
    mockToggle.mockResolvedValue({ error: "unauthenticated" });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    await waitFor(() => expect(screen.getByTestId("auth-modal")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false");
  });

  it("rolls back on a rejected mutation", async () => {
    mockToggle.mockRejectedValue(new Error("network error"));
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false"),
    );
  });
});
