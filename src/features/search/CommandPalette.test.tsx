import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import CommandPalette from "@/features/search/CommandPalette";

vi.mock("@/features/search/CommandPaletteDialog", () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-testid="palette-dialog" /> : null),
}));

const trigger = () => screen.getByRole("button", { name: "Open search palette" });

describe("CommandPalette", () => {
  it("starts closed and renders a shortcut trigger", () => {
    render(<CommandPalette />);
    expect(screen.queryByTestId("palette-dialog")).not.toBeInTheDocument();
    expect(trigger()).toHaveAttribute("aria-keyshortcuts", "Meta+K Control+K");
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

  it("opens when the trigger is clicked", () => {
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
});
