import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockSet, mockReset, mockRefresh, mockSaveFailed, mockShareLink, mockSuccess, mockDanger } = vi.hoisted(() => ({
  mockSuccess: vi.fn(),
  mockDanger: vi.fn(),
  mockSet: vi.fn(),
  mockReset: vi.fn(),
  mockRefresh: vi.fn(),
  mockSaveFailed: vi.fn(),
  mockShareLink: vi.fn(),
}));
vi.mock("@/lib/actions/calendarFeed", () => ({ setCalendarFeed: mockSet, resetCalendarFeed: mockReset }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => mockSaveFailed }));
vi.mock("@/features/common/ShareButton", () => ({ shareLink: mockShareLink }));

// AlertDialog's overlay needs matchMedia/ResizeObserver (absent in jsdom): render it inline when open.
// Switch, TextField and Button stay real; the real dialog is covered by scripts/visual/signed-in/calendar.mjs.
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

import CalendarFeedControl from "./CalendarFeedControl";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const NEW_TOKEN = "zYx-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const link = (token: string) => `${window.location.origin}/cal/${token}`;

// rerender(t) re-renders with a new server token under the same QueryClient, as router.refresh() would.
function setup(token: string | null) {
  const client = new QueryClient();
  const ui = (t: string | null) => (
    <QueryClientProvider client={client}>
      <CalendarFeedControl token={t} />
    </QueryClientProvider>
  );
  const { rerender } = render(ui(token));
  return { user: userEvent.setup(), rerender: (t: string | null) => rerender(ui(t)) };
}
const toggle = () => screen.getByRole("switch", { name: "Subscribe in your calendar" });
const linkField = () => screen.queryByLabelText("Calendar link");
const dialog = () => screen.queryByRole("alertdialog");
const inDialog = (name: string) =>
  screen.getAllByRole("button", { name }).find((b) => dialog()?.contains(b)) as HTMLElement;

beforeEach(() => vi.clearAllMocks());

describe("CalendarFeedControl", () => {
  it("off: says who can see what, and shows no link", () => {
    setup(null);
    expect(toggle()).not.toBeChecked();
    expect(
      screen.getByText(/Anyone with this link can see\s+which series you follow and which new episodes you have not watched\./),
    ).toBeInTheDocument();
    expect(linkField()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset link" })).not.toBeInTheDocument();
  });

  it("on: shows the absolute link read-only, copies it to the clipboard only, and offers a webcal link", async () => {
    const { user } = setup(TOKEN);
    // A secret link never goes to the OS share sheet, even where one exists.
    const share = vi.fn();
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    expect(toggle()).toBeChecked();
    expect(linkField()).toHaveValue(link(TOKEN));
    expect(linkField()).toHaveAttribute("readonly");
    expect(screen.getByRole("link", { name: "Open in calendar app" })).toHaveAttribute(
      "href",
      `webcal://${window.location.host}/cal/${TOKEN}`,
    );
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith(link(TOKEN));
    await waitFor(() => expect(mockSuccess).toHaveBeenCalledWith("Link copied"));
    expect(share).not.toHaveBeenCalled();
    expect(mockShareLink).not.toHaveBeenCalled();

    writeText.mockRejectedValue(new Error("denied"));
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(mockDanger).toHaveBeenCalledWith("Could not copy the link"));
    Reflect.deleteProperty(navigator, "share");
  });

  it("a refresh rendered before this tab's latest answer never brings a dead link back", async () => {
    mockSet.mockResolvedValue({ token: TOKEN });
    mockReset.mockResolvedValue({ token: NEW_TOKEN });
    const { user, rerender } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
    // Reset before the first router.refresh() has landed.
    await user.click(screen.getByRole("button", { name: "Reset link" }));
    await user.click(inDialog("Reset link"));
    await waitFor(() => expect(linkField()).toHaveValue(link(NEW_TOKEN)));
    // The first refresh arrives late, rendered before the reset: its token is already dead.
    rerender(TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
    // The second refresh catches up; after that a change made elsewhere is adopted again.
    rerender(NEW_TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
    rerender(null);
    expect(toggle()).not.toBeChecked();
    expect(linkField()).not.toBeInTheDocument();
  });

  it("on, then off before the first refresh lands: that late refresh never brings the dead link back", async () => {
    mockSet.mockResolvedValueOnce({ token: TOKEN }).mockResolvedValueOnce({ token: null });
    const { user, rerender } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
    await user.click(toggle());
    await user.click(inDialog("Turn off"));
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    // The prop is still the null from before both writes: it equals the answer only by coincidence.
    rerender(null);
    // The first refresh arrives late, rendered while the feed was on: its token is already dead.
    rerender(TOKEN);
    expect(toggle()).not.toBeChecked();
    expect(linkField()).not.toBeInTheDocument();
    // The last refresh catches up; after that a change made elsewhere is adopted again.
    rerender(null);
    expect(toggle()).not.toBeChecked();
    rerender(NEW_TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
  });

  it("a late refresh from before turning the feed back on does not switch it off", async () => {
    mockSet.mockResolvedValueOnce({ token: null }).mockResolvedValueOnce({ token: NEW_TOKEN });
    const { user, rerender } = setup(TOKEN);
    await user.click(toggle());
    await user.click(inDialog("Turn off"));
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    await user.click(toggle());
    await waitFor(() => expect(linkField()).toHaveValue(link(NEW_TOKEN)));
    rerender(null);
    expect(toggle()).toBeChecked();
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
  });

  it("turning on needs no confirmation, shows the minted link and refreshes", async () => {
    mockSet.mockResolvedValue({ token: TOKEN });
    const { user } = setup(null);
    await user.click(toggle());
    expect(mockSet).toHaveBeenCalledWith({ enabled: true });
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
    expect(dialog()).not.toBeInTheDocument();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("turning off asks first; Cancel writes nothing", async () => {
    const { user } = setup(TOKEN);
    await user.click(toggle());
    expect(dialog()).toHaveTextContent("Turn off the calendar link?");
    expect(mockSet).not.toHaveBeenCalled();
    await user.click(inDialog("Cancel"));
    expect(dialog()).not.toBeInTheDocument();
    expect(mockSet).not.toHaveBeenCalled();
    expect(toggle()).toBeChecked();
  });

  it("confirming turns it off and removes the link", async () => {
    mockSet.mockResolvedValue({ token: null });
    const { user } = setup(TOKEN);
    await user.click(toggle());
    await user.click(inDialog("Turn off"));
    expect(mockSet).toHaveBeenCalledWith({ enabled: false });
    await waitFor(() => expect(linkField()).not.toBeInTheDocument());
    expect(toggle()).not.toBeChecked();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("Reset link asks first, then shows the new link", async () => {
    mockReset.mockResolvedValue({ token: NEW_TOKEN });
    const { user } = setup(TOKEN);
    await user.click(screen.getByRole("button", { name: "Reset link" }));
    expect(dialog()).toHaveTextContent("Reset the calendar link?");
    expect(mockReset).not.toHaveBeenCalled();
    await user.click(inDialog("Reset link"));
    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(mockSet).not.toHaveBeenCalled();
    await waitFor(() => expect(linkField()).toHaveValue(link(NEW_TOKEN)));
    expect(toggle()).toBeChecked();
  });

  it("while a write is pending the switch moves, stays focusable and ignores another press", async () => {
    let resolve!: (v: { token: string }) => void;
    mockSet.mockReturnValue(new Promise((r) => (resolve = r)));
    const { user } = setup(null);
    await user.click(toggle());
    expect(toggle()).toBeChecked();
    expect(toggle()).not.toBeDisabled();
    await user.click(toggle());
    expect(mockSet).toHaveBeenCalledTimes(1);
    expect(dialog()).not.toBeInTheDocument();
    await act(async () => resolve({ token: TOKEN }));
    await waitFor(() => expect(linkField()).toHaveValue(link(TOKEN)));
  });

  it("a throw rolls back and fires the save-failed toast", async () => {
    mockSet.mockRejectedValue(new Error("network"));
    const { user } = setup(null);
    await user.click(toggle());
    await waitFor(() => expect(mockSaveFailed).toHaveBeenCalledTimes(1));
    expect(toggle()).not.toBeChecked();
    expect(linkField()).not.toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("signed out: no toast, the link stays as it was and the page is refreshed (it redirects)", async () => {
    mockReset.mockResolvedValue({ error: "unauthenticated" });
    const { user } = setup(TOKEN);
    await user.click(screen.getByRole("button", { name: "Reset link" }));
    await user.click(inDialog("Reset link"));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
    expect(mockSaveFailed).not.toHaveBeenCalled();
    expect(linkField()).toHaveValue(link(TOKEN));
  });

  it("adopts a token the server changed elsewhere", () => {
    const { rerender } = setup(TOKEN);
    rerender(NEW_TOKEN);
    expect(linkField()).toHaveValue(link(NEW_TOKEN));
    rerender(null);
    expect(toggle()).not.toBeChecked();
    expect(linkField()).not.toBeInTheDocument();
  });
});
