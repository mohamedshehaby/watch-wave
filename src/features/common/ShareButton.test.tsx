import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const { toastSuccess, toastDanger } = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastDanger: vi.fn(),
}));
vi.mock("@heroui/react", () => ({
  toast: { success: toastSuccess, danger: toastDanger },
}));

import ShareButton from "@/features/common/ShareButton";

const HREF = "http://localhost:3000/movies/42";

function setNavigator(props: Record<string, unknown>) {
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(window.navigator, key, {
      value,
      configurable: true,
      writable: true,
    });
  }
}

beforeEach(() => {
  Object.defineProperty(window, "location", {
    value: new URL(HREF),
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  // @ts-expect-error - removing the stub between tests
  delete window.navigator.share;
});

describe("ShareButton", () => {
  it("renders an icon button labelled Share", () => {
    setNavigator({ clipboard: { writeText: vi.fn() } });
    render(<ShareButton title="Test Movie" />);
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
  });

  it("uses navigator.share with the page title and URL when it exists", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: "Test Movie", url: HREF }));
    expect(writeText).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("falls back to the clipboard and confirms with a toast when share is unavailable", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(HREF));
    expect(toastSuccess).toHaveBeenCalledWith("Link copied");
  });

  it("stays silent when the visitor dismisses the native share sheet", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("cancelled", "AbortError"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(share).toHaveBeenCalled());
    // An AbortError is the visitor closing the sheet, not a failure: it must
    // not silently copy to the clipboard behind their back.
    expect(writeText).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastDanger).not.toHaveBeenCalled();
  });

  it("stays silent when share is clicked again while the share sheet is already open", async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException("share already in progress", "InvalidStateError"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(share).toHaveBeenCalled());
    // The first click's sheet is still open; copying behind it would be a
    // second, unrequested action.
    expect(writeText).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastDanger).not.toHaveBeenCalled();
  });

  it("falls back to the clipboard when share fails for any other reason", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("no permission", "NotAllowedError"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, clipboard: { writeText } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(HREF));
    expect(toastSuccess).toHaveBeenCalledWith("Link copied");
  });

  it("warns and shows a danger toast, without throwing, when the clipboard is blocked", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setNavigator({ clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(toastDanger).toHaveBeenCalledWith("Could not copy the link"));
    expect(warn).toHaveBeenCalled();
  });

  it("shows a danger toast when the browser has no clipboard API at all", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setNavigator({ clipboard: undefined });

    render(<ShareButton title="Test Movie" />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    await waitFor(() => expect(toastDanger).toHaveBeenCalledWith("Could not copy the link"));
  });
});
