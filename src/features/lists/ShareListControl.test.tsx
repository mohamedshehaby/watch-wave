import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockSetSharing, mockRefresh, mockSaveFailed, mockSuccess, mockDanger } = vi.hoisted(() => ({
  mockSetSharing: vi.fn(),
  mockRefresh: vi.fn(),
  mockSaveFailed: vi.fn(),
  mockSuccess: vi.fn(),
  mockDanger: vi.fn(),
}));
vi.mock("@/lib/actions/customLists", () => ({ setListSharing: mockSetSharing }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => mockSaveFailed }));

// AlertDialog's overlay needs matchMedia/ResizeObserver (absent in jsdom): render it inline when open.
// Switch, TextField and Button stay real; the real dialog is covered by scripts/visual/signed-in/lists.mjs.
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  const Pass = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Backdrop = ({ children, isOpen }: { children?: ReactNode; isOpen?: boolean }) =>
    isOpen ? <div role="alertdialog">{children}</div> : null;
  return {
    ...actual,
    AlertDialog: Object.assign(Pass, { Backdrop, Container: Pass, Dialog: Pass, Header: Pass, Heading: Pass, Body: Pass, Footer: Pass }),
    toast: { ...actual.toast, success: mockSuccess, danger: mockDanger },
  };
});

import ShareListControl from "./ShareListControl";

const ID = "cjld2cjxh0000qzrmn831i7rn";
const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const NEW_TOKEN = "zYx-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const link = (token: string) => `${window.location.origin}/l/${token}`;

// rerender(t) re-renders with a new server token under the same QueryClient, as router.refresh() would.
function setup(token: string | null) {
  const client = new QueryClient();
  const ui = (t: string | null) => (
    <QueryClientProvider client={client}>
      <ShareListControl listId={ID} name="Weekend picks" token={t} />
    </QueryClientProvider>
  );
  const { rerender } = render(ui(token));
  return { user: userEvent.setup(), rerender: (t: string | null) => rerender(ui(t)) };
}
const toggle = () => screen.getByRole("switch", { name: "Share with a link" });
const linkField = () => screen.queryByLabelText("Share link");

beforeEach(() => vi.clearAllMocks());

describe("ShareListControl", () => {
  it("off: explains what sharing does and shows no link", () => {
    setup(null);
    expect(toggle()).not.toBeChecked();
    expect(screen.getByText(/^Anyone with the link can view this list\./)).toBeInTheDocument();
    expect(linkField()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy link" })).not.toBeInTheDocument();
  });

  it("on from the server: shows the absolute link, read-only", () => {
    setup(TOKEN);
    expect(toggle()).toBeChecked();
    expect(linkField()).toHaveValue(link(TOKEN));
    expect(linkField()).toHaveAttribute("readonly");
  });

  it("turning on needs no confirmation, then shows the new link and refreshes the page", async () => {
    mockSetSharing.mockResolvedValue({ token: NEW_TOKEN });
    const { user } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(NEW_TOKEN)));
    expect(mockSetSharing).toHaveBeenCalledWith({ listId: ID, enabled: true });
    expect(toggle()).toBeChecked();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("while a write is pending the switch reads as on, stays focusable but read-only, and ignores presses", async () => {
    let resolve!: (v: unknown) => void;
    mockSetSharing.mockReturnValue(new Promise((r) => (resolve = r)));
    const { user } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(toggle()).toHaveAttribute("aria-readonly", "true"));
    expect(toggle()).toBeChecked();
    expect(toggle()).not.toBeDisabled();
    await user.click(toggle());
    expect(mockSetSharing).toHaveBeenCalledTimes(1);
    resolve({ token: TOKEN });
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
  });

  it("Copy link copies the link and confirms with a toast (jsdom has no navigator.share)", async () => {
    const { user } = setup(TOKEN);
    // userEvent.setup() installs its own clipboard stub; spy on that one.
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(link(TOKEN)));
    expect(mockSuccess).toHaveBeenCalledWith("Link copied");
    expect(mockDanger).not.toHaveBeenCalled();
  });

  it("turning off asks first; Cancel keeps the link", async () => {
    const { user } = setup(TOKEN);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await user.click(toggle());
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Stop sharing?");
    expect(screen.getByRole("alertdialog")).toHaveTextContent("The current link stops working and won't come back.");
    expect(mockSetSharing).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(toggle()).toBeChecked();
    expect(linkField()).toHaveValue(link(TOKEN));
  });

  it("confirming Stop sharing turns it off and removes the link", async () => {
    mockSetSharing.mockResolvedValue({ token: null });
    const { user } = setup(TOKEN);
    await user.click(toggle());
    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    expect(mockSetSharing).toHaveBeenCalledWith({ listId: ID, enabled: false });
    expect(toggle()).not.toBeChecked();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("a failed write toasts and leaves sharing as it was", async () => {
    mockSetSharing.mockRejectedValue(new Error("boom"));
    const { user } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(mockSaveFailed).toHaveBeenCalledTimes(1));
    expect(toggle()).not.toBeChecked();
    expect(linkField()).not.toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("adopts a new token from the server, e.g. after another tab rotated or stopped the link", () => {
    const { rerender } = setup(TOKEN);
    rerender(NEW_TOKEN);
    expect(toggle()).toBeChecked();
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
    rerender(null);
    expect(toggle()).not.toBeChecked();
    expect(linkField()).not.toBeInTheDocument();
  });

  it("keeps focus on the switch when a new token arrives (adopted in place, not remounted)", () => {
    const { rerender } = setup(TOKEN);
    act(() => toggle().focus());
    expect(toggle()).toHaveFocus();
    rerender(NEW_TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
    expect(toggle()).toHaveFocus();
  });

  it("an unchanged server token never clobbers this tab's own toggle, pending or answered", async () => {
    let resolve!: (v: unknown) => void;
    mockSetSharing.mockReturnValue(new Promise((r) => (resolve = r)));
    const { user, rerender } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(toggle()).toHaveAttribute("aria-readonly", "true"));
    rerender(null);
    expect(toggle()).toBeChecked();
    resolve({ token: TOKEN });
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
    // The refresh has not landed yet, so the prop is still the old null: keep the answered token.
    rerender(null);
    expect(toggle()).toBeChecked();
    expect(linkField()).toHaveValue(link(TOKEN));
  });

  it("a refresh rendered before this tab's latest answer never brings a dead link back", async () => {
    mockSetSharing
      .mockResolvedValueOnce({ token: TOKEN })
      .mockResolvedValueOnce({ token: null })
      .mockResolvedValueOnce({ token: NEW_TOKEN });
    const { user, rerender } = setup(null);
    // On, off, on again, all before the first router.refresh() has landed.
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
    await user.click(toggle());
    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(NEW_TOKEN)));
    // The first refresh arrives late, rendered before the link was stopped: its token is already dead.
    rerender(TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
    // The last refresh catches up; after that a change made elsewhere is adopted again.
    rerender(NEW_TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
    rerender(null);
    expect(toggle()).not.toBeChecked();
    expect(linkField()).not.toBeInTheDocument();
  });

  it("on, then off before the first refresh lands: that late refresh never brings the dead link back", async () => {
    mockSetSharing.mockResolvedValueOnce({ token: TOKEN }).mockResolvedValueOnce({ token: null });
    const { user, rerender } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
    await user.click(toggle());
    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    // The prop is still the null from before both writes: it equals the answer only by coincidence.
    rerender(null);
    // The first refresh arrives late, rendered while the link was on: its token is already dead.
    rerender(TOKEN);
    expect(toggle()).not.toBeChecked();
    expect(linkField()).not.toBeInTheDocument();
    // The last refresh catches up; after that a change made elsewhere is adopted again.
    rerender(null);
    expect(toggle()).not.toBeChecked();
    rerender(NEW_TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
  });

  it("a late refresh from before sharing was turned back on does not switch it off", async () => {
    mockSetSharing.mockResolvedValueOnce({ token: null }).mockResolvedValueOnce({ token: NEW_TOKEN });
    const { user, rerender } = setup(TOKEN);
    await user.click(toggle());
    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(NEW_TOKEN)));
    rerender(null);
    expect(toggle()).toBeChecked();
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
  });

  it.each([["unauthenticated"], ["notFound"]])("on %s refreshes, so the page redirects or 404s", async (error) => {
    mockSetSharing.mockResolvedValue({ error });
    const { user } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(mockSaveFailed).not.toHaveBeenCalled();
    expect(linkField()).not.toBeInTheDocument();
  });
});
