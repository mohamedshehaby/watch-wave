import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockSet, mockRefresh, mockToast } = vi.hoisted(() => ({
  mockSet: vi.fn(),
  mockRefresh: vi.fn(),
  mockToast: vi.fn(),
}));
vi.mock("@/lib/actions/customLists", () => ({ setListMembership: mockSet }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => mockToast }));

import RemoveFromListButton from "./RemoveFromListButton";

const media = { mediaType: "tv" as const, tmdbId: 51025, title: "Show", posterPath: "/p.jpg" };
const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RemoveFromListButton listId="c1" media={media} />
    </QueryClientProvider>,
  );
const button = () => screen.getByRole("button", { name: "Remove Show from this list" });

beforeEach(() => vi.clearAllMocks());

describe("RemoveFromListButton", () => {
  it("removes the title from the list and refreshes the page", async () => {
    mockSet.mockResolvedValue({ member: false });
    mount();
    fireEvent.click(button());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(mockSet).toHaveBeenCalledWith({ ...media, listId: "c1", member: false });
  });

  it("is aria-disabled and ignores clicks while pending", async () => {
    mockSet.mockReturnValue(new Promise(() => {}));
    mount();
    fireEvent.click(button());
    await waitFor(() => expect(button()).toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(button());
    expect(mockSet).toHaveBeenCalledTimes(1);
  });

  it("toasts when the action throws", async () => {
    mockSet.mockRejectedValue(new Error("boom"));
    mount();
    fireEvent.click(button());
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("refreshes without a toast on unauthenticated", async () => {
    mockSet.mockResolvedValue({ error: "unauthenticated" });
    mount();
    fireEvent.click(button());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(mockToast).not.toHaveBeenCalled();
  });
});
