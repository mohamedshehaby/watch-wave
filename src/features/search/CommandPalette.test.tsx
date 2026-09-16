import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import CommandPalette from "@/features/search/CommandPalette";

vi.mock("@/features/search/CommandPaletteDialog", () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-testid="palette-dialog" /> : null),
}));

const trigger = () => screen.getByRole("button", { name: "Open search palette" });

describe("CommandPalette", () => {
  it("starts closed and renders a search field as its trigger", () => {
    render(<CommandPalette />);
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
    expect(trigger()).toHaveAttribute("aria-keyshortcuts", "Meta+K Control+K");
    // The field reads as the navbar's search box, not as a shortcut hint: the
    // separate Cmd+K button is gone, the shortcut itself is not.
    expect(trigger()).toHaveTextContent("Search...");
    expect(screen.queryByText("K", { selector: "kbd, kbd *" })).not.toBeInTheDocument();
  });

  it("opens on Cmd+K", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("opens on Ctrl+K", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("opens on an uppercase K (Shift held)", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "K", metaKey: true });
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("toggles shut on a second Cmd+K", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
  });

  it("ignores a bare k and other modified keys", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k" });
    fireEvent.keyDown(document, { key: "j", metaKey: true });
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
  });

  it("opens the full search overlay when the field is clicked", () => {
    render(<CommandPalette />);
    fireEvent.click(trigger());
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("stops listening after unmount", () => {
    const { unmount } = render(<CommandPalette />);
    unmount();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
  });
  it("ignores auto-repeated keydowns while the keys are held", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    // One repeat event: without the guard it would toggle the dialog shut.
    fireEvent.keyDown(document, { key: "k", metaKey: true, repeat: true });
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("matches the physical K key on a non-Latin layout", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "л", code: "KeyK", ctrlKey: true });
    expect(screen.getByTestId("palette-dialog")).toBeInTheDocument();
  });

  it("does not match a Latin k typed on a key whose code is not KeyK", () => {
    render(<CommandPalette />);
    fireEvent.keyDown(document, { key: "k", code: "KeyV", ctrlKey: true });
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
  });
});
