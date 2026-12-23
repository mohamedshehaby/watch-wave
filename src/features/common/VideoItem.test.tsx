import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import VideoItem from "@/features/common/VideoItem";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

// The same stand-in as Lightbox.test.tsx: React Aria's overlay needs matchMedia and ResizeObserver,
// which jsdom lacks. The real overlay is covered by behavior check 4.
vi.mock("@heroui/react", async () => {
  const { useState } = await import("react");
  type P = { children?: ReactNode; isOpen?: boolean; "aria-label"?: string };
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  return {
    useOverlayState: () => {
      const [isOpen, setOpen] = useState(false);
      return { isOpen, setOpen, open: () => setOpen(true) };
    },
    Modal: {
      Backdrop: ({ isOpen, children }: P) => (isOpen ? <div>{children}</div> : null),
      Container: Passthrough,
      Dialog: ({ children, ...rest }: P) => <div role="dialog" aria-label={rest["aria-label"]}>{children}</div>,
      Header: Passthrough,
      Body: Passthrough,
      CloseTrigger: ({ children }: P) => <button type="button" aria-label="Close">{children}</button>,
    },
  };
});

const video = { key: "abc123", name: "Official Trailer" };

describe("VideoItem", () => {
  it("opens from a real button named after the video, with a decorative thumbnail", () => {
    const { container } = render(<VideoItem video={video} />);
    const opener = screen.getByRole("button", { name: "Play Official Trailer" });
    expect(opener).toHaveAttribute("type", "button");
    // The name is the button's; a second copy on the thumbnail would be read twice.
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Official Trailer" });
    // The dialog is not inside the tile, so a click in it cannot reach the opener.
    expect(opener.parentElement).not.toContainElement(dialog);
  });

  it("titles the player frame", () => {
    render(<VideoItem video={video} />);
    fireEvent.click(screen.getByRole("button", { name: "Play Official Trailer" }));
    const frame = screen.getByTitle("Official Trailer");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("src", "https://www.youtube.com/embed/abc123");
  });
});
