import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ImageGallery from "@/features/common/ImageGallery";
import type { ImageInfo } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

// ImageGallery renders Lightbox, so the same HeroUI stand-in is needed here:
// React Aria's overlay portal needs window.matchMedia/ResizeObserver, which jsdom
// does not implement. See Lightbox.test.tsx and behavior check 31.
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

const images: ImageInfo[] = [{ path: "/a.jpg", width: 1920, height: 1080, aspectRatio: 1.778 }];

describe("ImageGallery", () => {
  it("renders nothing when the list is empty, so the optional section disappears", () => {
    const { container } = render(<ImageGallery images={[]} title="Dune" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders an Images heading and the thumbnail row", () => {
    render(<ImageGallery images={images} title="Dune" />);
    expect(screen.getByRole("heading", { name: "Images" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open image 1 of 1" })).toBeInTheDocument();
  });

  it("takes a different heading for the episode stills row", () => {
    render(<ImageGallery images={images} title="Winter Is Coming" heading="Stills" />);
    expect(screen.getByRole("heading", { name: "Stills" })).toBeInTheDocument();
  });
});
