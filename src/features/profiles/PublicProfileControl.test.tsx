import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockSet, mockRefresh, mockSaveFailed, mockSuccess } = vi.hoisted(() => ({
  mockSet: vi.fn(),
  mockRefresh: vi.fn(),
  mockSaveFailed: vi.fn(),
  mockSuccess: vi.fn(),
}));
vi.mock("@/lib/actions/publicProfile", () => ({ setPublicProfile: mockSet }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => mockSaveFailed }));
// AlertDialog's overlay needs matchMedia/ResizeObserver (absent in jsdom): render it inline when open.
// The real dialog is covered by scripts/visual/signed-in/public-profile.mjs.
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  const Pass = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Backdrop = ({ children, isOpen }: { children?: ReactNode; isOpen?: boolean }) =>
    isOpen ? <div role="alertdialog">{children}</div> : null;
  return {
    ...actual,
    AlertDialog: Object.assign(Pass, { Backdrop, Container: Pass, Dialog: Pass, Header: Pass, Heading: Pass, Body: Pass, Footer: Pass }),
    toast: { ...actual.toast, success: mockSuccess, danger: vi.fn() },
  };
});

import PublicProfileControl from "./PublicProfileControl";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const NEW_TOKEN = "zYx-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const link = (token: string) => `${window.location.origin}/u/${token}`;

function setup(token: string | null) {
  const client = new QueryClient();
  const ui = (t: string | null) => (
    <QueryClientProvider client={client}>
      <PublicProfileControl token={t} />
    </QueryClientProvider>
  );
  const { rerender } = render(ui(token));
  return { user: userEvent.setup(), rerender: (t: string | null) => rerender(ui(t)) };
}
const toggle = () => screen.getByRole("switch", { name: "Share a public profile" });
const linkField = () => screen.queryByLabelText("Profile link");

beforeEach(() => vi.clearAllMocks());

describe("PublicProfileControl", () => {
  it("off: says what is shown and what never is, and shows no link", () => {
    setup(null);
    expect(toggle()).not.toBeChecked();
    expect(screen.getByText(/Never your email, notes, lists or watchlist\.$/)).toBeInTheDocument();
    expect(linkField()).not.toBeInTheDocument();
  });

  it("on from the server: the absolute link, read-only and left to right, plus Copy and Open", () => {
    setup(TOKEN);
    expect(toggle()).toBeChecked();
    expect(linkField()).toHaveValue(link(TOKEN));
    expect(linkField()).toHaveAttribute("readonly");
    expect(linkField()).toHaveAttribute("dir", "ltr");
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", `/u/${TOKEN}`);
  });

  it("turning on needs no confirmation, then shows the new link and refreshes", async () => {
    mockSet.mockResolvedValue({ token: NEW_TOKEN });
    const { user } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(NEW_TOKEN)));
    expect(mockSet).toHaveBeenCalledWith({ enabled: true });
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("while a write is pending the switch stays focusable but read-only, and ignores presses", async () => {
    let resolve!: (v: unknown) => void;
    mockSet.mockReturnValue(new Promise((r) => (resolve = r)));
    const { user } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(toggle()).toHaveAttribute("aria-readonly", "true"));
    expect(toggle()).not.toBeDisabled();
    await user.click(toggle());
    expect(mockSet).toHaveBeenCalledTimes(1);
    resolve({ token: TOKEN });
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
  });

  it("Copy link shares or copies the link (jsdom has no navigator.share: the clipboard and a toast)", async () => {
    const { user } = setup(TOKEN);
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(link(TOKEN)));
    expect(mockSuccess).toHaveBeenCalledWith("Link copied");
  });

  it("turning off asks first; Cancel keeps it, Turn off removes the link", async () => {
    mockSet.mockResolvedValue({ token: null });
    const { user } = setup(TOKEN);
    await user.click(toggle());
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Turn off your public profile?");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mockSet).not.toHaveBeenCalled();
    expect(linkField()).toHaveValue(link(TOKEN));
    await user.click(toggle());
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    expect(mockSet).toHaveBeenCalledWith({ enabled: false });
    expect(toggle()).not.toBeChecked();
  });

  it("a failed write toasts and leaves it as it was, without a refresh", async () => {
    mockSet.mockRejectedValue(new Error("boom"));
    const { user } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(mockSaveFailed).toHaveBeenCalledTimes(1));
    expect(toggle()).not.toBeChecked();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("adopts a changed server token, and a stale refresh does not bring a dead link back", async () => {
    const { rerender, user } = setup(TOKEN);
    rerender(NEW_TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
    mockSet.mockResolvedValue({ token: null });
    await user.click(toggle());
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    rerender(TOKEN); // a refresh rendered before the off write
    expect(linkField()).not.toBeInTheDocument();
    rerender(null);
    expect(toggle()).not.toBeChecked();
  });
});
