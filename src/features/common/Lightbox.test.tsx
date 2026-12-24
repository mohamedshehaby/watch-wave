import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Lightbox, { stepIndex } from "@/features/common/Lightbox";
import type { ImageInfo } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

// HeroUI v3's Modal renders through React Aria's overlay portal, which needs
// window.matchMedia and ResizeObserver — jsdom implements neither. The real
// overlay (including Escape-to-close and the focus trap) is covered in a real
// browser by behavior check 31; this stand-in keeps Lightbox's own logic — which
// image opens, arrow stepping and wrap-around, the counter, the alt text — under
// unit test.
vi.mock("@heroui/react", () => {
  type P = { children?: ReactNode; isOpen?: boolean; "aria-label"?: string };
  const Backdrop = ({ isOpen, children }: P) => (isOpen ? <div>{children}</div> : null);
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  const Dialog = ({ children, ...rest }: P) => (
    <div role="dialog" aria-label={rest["aria-label"]}>
      {children}
    </div>
  );
  const CloseTrigger = ({ children }: P) => (
    <button type="button" aria-label="Close">
      {children}
    </button>
  );
  return {
    Modal: {
      Backdrop,
      Container: Passthrough,
      Dialog,
      Header: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
      CloseTrigger,
    },
  };
});

const images: ImageInfo[] = [
  { path: "/a.jpg", width: 1920, height: 1080, aspectRatio: 1.778 },
  { path: "/b.jpg", width: 1920, height: 1080, aspectRatio: 1.778 },
  { path: "/c.jpg", width: 1920, height: 1080, aspectRatio: 1.778 },
];

describe("stepIndex", () => {
  it("moves forward and backward inside the list", () => {
    expect(stepIndex(0, 1, 3)).toBe(1);
    expect(stepIndex(2, -1, 3)).toBe(1);
  });

  it("wraps past both ends", () => {
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(2);
  });

  it("returns 0 for an empty list instead of NaN", () => {
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});

describe("Lightbox", () => {
  it("renders nothing without images", () => {
    const { container } = render(<Lightbox images={[]} title="Dune" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one thumbnail button per image and no dialog until one is clicked", () => {
    render(<Lightbox images={images} title="Dune" />);
    expect(screen.getAllByRole("button", { name: /^Open image \d of 3$/ })).toHaveLength(3);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens at the clicked index, showing the counter and the full-size image", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 2 of 3" }));
    expect(screen.getByRole("dialog", { name: "Dune images" })).toBeInTheDocument();
    expect(screen.getByText("2 / 3", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Dune image 2" })).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/original/b.jpg",
    );
  });

  it("steps with ArrowRight and ArrowLeft, wrapping at both ends", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 3 of 3" }));
    expect(screen.getByText("3 / 3", { selector: "span" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("1 / 3", { selector: "span" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("3 / 3", { selector: "span" })).toBeInTheDocument();
  });

  it("ignores arrow keys while it is closed, so the page's own key handling is untouched", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "Open image 1 of 3" }));
    expect(screen.getByText("1 / 3", { selector: "span" })).toBeInTheDocument();
  });

  it("announces the position politely when the picture changes", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 1 of 3" }));
    const status = screen.getByText("Image 1 of 3");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveAttribute("aria-atomic", "true");
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    // The same node, so a screen reader hears the change.
    expect(status).toHaveTextContent("Image 2 of 3");
    // The visible "2 / 3" would be read as "2 slash 3": it is left to sighted readers.
    expect(screen.getByText("2 / 3", { selector: "span" })).toHaveAttribute("aria-hidden", "true");
  });

  it("steps with the previous/next buttons too", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 1 of 3" }));
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    expect(screen.getByText("2 / 3", { selector: "span" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    expect(screen.getByText("1 / 3", { selector: "span" })).toBeInTheDocument();
  });

  it("leaves other keys alone while open", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "Open image 2 of 3" }));
    fireEvent.keyDown(window, { key: "a" });
    expect(screen.getByText("2 / 3", { selector: "span" })).toBeInTheDocument();
  });
});
