import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FavoriteButton from "@/features/favorites/FavoriteButton";
import { toggleFavorite } from "@/lib/actions/favorites";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/actions/favorites", () => ({ toggleFavorite: vi.fn() }));
const saveFailedToast = vi.hoisted(() => vi.fn());
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => saveFailedToast }));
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
  beforeEach(() => vi.clearAllMocks());

  it("renders the initial state with correct aria attributes", () => {
    renderButton();
    expect(screen.getByRole("button", { name: "Add to favorites" })).not.toHaveAttribute("aria-pressed");
  });

  it("reflects an initial favorite as pressed", () => {
    renderButton({ initialIsFavorite: true });
    expect(screen.getByRole("button", { name: "Remove from favorites" })).not.toHaveAttribute("aria-pressed");
  });

  it("optimistically toggles on click and confirms on success", async () => {
    mockToggle.mockResolvedValue({ isFavorite: true });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    expect(screen.getByRole("button", { name: "Remove from favorites" })).not.toHaveAttribute("aria-pressed");
    await waitFor(() =>
      expect(mockToggle).toHaveBeenCalledWith({
        mediaType: "movie", tmdbId: 969681, title: "Test Movie", posterPath: null, want: true,
      }),
    );
  });

  it("refreshes the router cache after a confirmed toggle only", async () => {
    mockToggle.mockResolvedValueOnce({ error: "unauthenticated" }).mockResolvedValueOnce({ isFavorite: true });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    await waitFor(() => expect(screen.getByTestId("auth-modal")).toBeInTheDocument());
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it("does not refresh when refreshOnSave is false (the /favorites grid keeps an un-hearted card)", async () => {
    mockToggle.mockResolvedValue({ isFavorite: false });
    renderButton({ initialIsFavorite: true, refreshOnSave: false });
    fireEvent.click(screen.getByRole("button", { name: "Remove from favorites" }));
    await waitFor(() => expect(mockToggle).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add to favorites" })).toBeInTheDocument());
    expect(refresh).not.toHaveBeenCalled();
  });

  it("rolls back and opens the auth modal when unauthenticated", async () => {
    mockToggle.mockResolvedValue({ error: "unauthenticated" });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    await waitFor(() => expect(screen.getByTestId("auth-modal")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Add to favorites" })).not.toHaveAttribute("aria-pressed");
    expect(saveFailedToast).not.toHaveBeenCalled();
  });

  it("a second heart clicked while the sign-in dialog is open or loading does not stack another", async () => {
    mockToggle.mockResolvedValue({ error: "unauthenticated" });
    renderButton();
    renderButton({ tmdbId: 2 });
    for (const heart of screen.getAllByRole("button", { name: "Add to favorites" })) fireEvent.click(heart);
    await waitFor(() => expect(mockToggle).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId("auth-modal")).toBeInTheDocument());
    expect(screen.getAllByTestId("auth-modal")).toHaveLength(1);
  });

  it("marks itself aria-disabled while pending and ignores a second click", async () => {
    mockToggle.mockReturnValue(new Promise(() => {}));
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    const b = await screen.findByRole("button", { name: "Remove from favorites" });
    await waitFor(() => expect(b).toHaveAttribute("aria-disabled", "true"));
    expect(b).not.toBeDisabled();
    fireEvent.click(b);
    expect(mockToggle).toHaveBeenCalledTimes(1);
  });

  it("rolls back on a rejected mutation", async () => {
    mockToggle.mockRejectedValue(new Error("network error"));
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add to favorites" })).not.toHaveAttribute("aria-pressed"),
    );
    expect(saveFailedToast).toHaveBeenCalledTimes(1);
  });
});
