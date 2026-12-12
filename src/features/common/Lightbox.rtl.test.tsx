import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Lightbox from "@/features/common/Lightbox";
import type { ImageInfo } from "@/lib/types";

// The Arabic page: Arabic messages and a right-to-left locale (vitest.setup.ts renders English otherwise).
vi.mock("next-intl", async () => {
  const { createTranslator } = await import("use-intl/core");
  const { messages } = await import("@/i18n/messages");
  return {
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never }),
  };
});

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

// The same stand-in for React Aria's overlay as Lightbox.test.tsx (jsdom has no matchMedia/ResizeObserver).
vi.mock("@heroui/react", () => {
  type P = { children?: ReactNode; isOpen?: boolean; "aria-label"?: string };
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  return {
    Modal: {
      Backdrop: ({ isOpen, children }: P) => (isOpen ? <div>{children}</div> : null),
      Container: Passthrough,
      Dialog: ({ children, ...rest }: P) => (
        <div role="dialog" aria-label={rest["aria-label"]}>
          {children}
        </div>
      ),
      Header: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
      CloseTrigger: Passthrough,
    },
  };
});

const images: ImageInfo[] = ["/a.jpg", "/b.jpg", "/c.jpg"].map((path) => ({ path, width: 1920, height: 1080, aspectRatio: 1.778 }));

describe("Lightbox in Arabic", () => {
  it("is labelled in Arabic and steps forward with ArrowLeft, the way the strip runs", () => {
    render(<Lightbox images={images} title="Dune" />);
    fireEvent.click(screen.getByRole("button", { name: "فتح الصورة 1 من 3" }));
    expect(screen.getByRole("dialog", { name: "صور \u2068Dune\u2069" })).toBeInTheDocument();
    expect(screen.getByText("1 / 3")).toHaveAttribute("dir", "ltr");

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(screen.getByAltText("\u2068Dune\u2069: الصورة 2")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("1 / 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "الصورة التالية" }));
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });
});
