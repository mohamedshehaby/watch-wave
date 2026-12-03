import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import StatusControls from "./StatusControls";
import { getWatchStatus, setWatchStatus } from "@/lib/actions/watchStatus";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { saveFailedToast } from "@/features/common/saveFailedToast";

vi.mock("@/lib/actions/watchStatus", () => ({ getWatchStatus: vi.fn(), setWatchStatus: vi.fn() }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));
vi.mock("@/features/common/saveFailedToast", () => ({ saveFailedToast: vi.fn() }));

const media = { mediaType: "movie" as const, tmdbId: 969681, title: "Test Movie", posterPath: null };
const never = () => new Promise<never>(() => {});

function signedIn() {
  vi.mocked(useCurrentUser).mockReturnValue({ user: { id: "user1" }, isLoading: false, error: null } as never);
}
function signedOut() {
  vi.mocked(useCurrentUser).mockReturnValue({ user: null, isLoading: false, error: null } as never);
}
function renderControls() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const utils = render(
    <QueryClientProvider client={client}>
      <StatusControls {...media} />
    </QueryClientProvider>,
  );
  return { ...utils, invalidate };
}
const pressed = (name: string) => screen.findByRole("button", { name });
const unpressed = (name: string) => screen.findByRole("button", { name });

describe("StatusControls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signedIn();
  });

  it("renders nothing and never queries when signed out", () => {
    signedOut();
    const { container } = renderControls();
    expect(container).toBeEmptyDOMElement();
    expect(getWatchStatus).not.toHaveBeenCalled();
  });

  it("renders nothing while the current user is still loading", () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: undefined, isLoading: true, error: null } as never);
    const { container } = renderControls();
    expect(container).toBeEmptyDOMElement();
    expect(getWatchStatus).not.toHaveBeenCalled();
  });

  it("renders nothing until the status query resolves", () => {
    vi.mocked(getWatchStatus).mockReturnValue(never());
    const { container } = renderControls();
    expect(container).toBeEmptyDOMElement();
  });

  it("sets no aria-pressed on either button", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue("watchlist");
    renderControls();
    expect(await pressed("Remove from watchlist")).not.toHaveAttribute("aria-pressed");
    expect(await unpressed("Mark as watched")).not.toHaveAttribute("aria-pressed");
  });

  it("shows both buttons unpressed when the title has no status", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue(null);
    renderControls();
    await unpressed("Add to watchlist");
    await unpressed("Mark as watched");
  });

  it("shows the bookmark pressed for 'watchlist'", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue("watchlist");
    renderControls();
    await pressed("Remove from watchlist");
    await unpressed("Mark as watched");
  });

  it("optimistically sets watchlist and sends the full media payload", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue(null);
    vi.mocked(setWatchStatus).mockResolvedValue({ status: "watchlist" });
    renderControls();
    fireEvent.click(await screen.findByRole("button", { name: "Add to watchlist" }));
    await pressed("Remove from watchlist");
    await waitFor(() =>
      expect(setWatchStatus).toHaveBeenCalledWith({ ...media, status: "watchlist" }),
    );
  });

  it("replaces watchlist with watched when the check is chosen", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue("watchlist");
    vi.mocked(setWatchStatus).mockResolvedValue({ status: "watched" });
    renderControls();
    fireEvent.click(await screen.findByRole("button", { name: "Mark as watched" }));
    await pressed("Mark as unwatched");
    await unpressed("Add to watchlist");
    expect(setWatchStatus).toHaveBeenCalledWith(expect.objectContaining({ status: "watched" }));
  });

  it("clears the status when the active button is chosen", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue("watched");
    vi.mocked(setWatchStatus).mockResolvedValue({ status: null });
    renderControls();
    fireEvent.click(await screen.findByRole("button", { name: "Mark as unwatched" }));
    await unpressed("Mark as watched");
    await unpressed("Add to watchlist");
    expect(setWatchStatus).toHaveBeenCalledWith(expect.objectContaining({ status: null }));
  });

  it("marks both buttons aria-disabled while pending and ignores a second click", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue(null);
    vi.mocked(setWatchStatus).mockReturnValue(never());
    renderControls();
    fireEvent.click(await screen.findByRole("button", { name: "Add to watchlist" }));
    await waitFor(() => {
      for (const name of ["Remove from watchlist", "Mark as watched"]) {
        const b = screen.getByRole("button", { name });
        expect(b).toHaveAttribute("aria-disabled", "true");
        expect(b).not.toBeDisabled();
      }
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark as watched" }));
    expect(setWatchStatus).toHaveBeenCalledTimes(1);
  });

  it("rolls back when the mutation rejects", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue(null);
    let reject!: (e: Error) => void;
    vi.mocked(setWatchStatus).mockReturnValue(new Promise((_, r) => (reject = r)));
    renderControls();
    fireEvent.click(await screen.findByRole("button", { name: "Add to watchlist" }));
    await pressed("Remove from watchlist");
    reject(new Error("boom"));
    await unpressed("Add to watchlist");
    expect(saveFailedToast).toHaveBeenCalledTimes(1);
  });

  it("rolls back and invalidates the user when the server answers unauthenticated", async () => {
    vi.mocked(getWatchStatus).mockResolvedValue(null);
    let resolve!: (v: { error: "unauthenticated" }) => void;
    vi.mocked(setWatchStatus).mockReturnValue(new Promise((r) => (resolve = r)));
    const { invalidate } = renderControls();
    fireEvent.click(await screen.findByRole("button", { name: "Add to watchlist" }));
    await pressed("Remove from watchlist");
    resolve({ error: "unauthenticated" });
    await unpressed("Add to watchlist");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user"] });
    expect(saveFailedToast).not.toHaveBeenCalled();
  });
});
