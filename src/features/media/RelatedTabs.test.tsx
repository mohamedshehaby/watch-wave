import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RelatedTabs from "@/features/media/RelatedTabs";
import type { MediaSummary } from "@/lib/types";

// Signed out: no seen marks, and no QueryClient needed.
vi.mock("@/features/library/useSeenKeys", () => ({ useSeenKeys: () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  }
  // jsdom implements no Web Animations API, but react-aria's tab indicator
  // calls getAnimations() when the selection actually moves between tabs.
  // TS's DOM lib claims the method exists, so the runtime gap needs a cast.
  const elementProto = Element.prototype as { getAnimations?: () => Animation[] };
  if (!elementProto.getAnimations) {
    elementProto.getAnimations = () => [];
  }
});

const item = (id: number, title: string): MediaSummary => ({
  mediaType: "movie",
  id,
  title,
  overview: "",
  posterPath: null,
  backdropPath: "/b.jpg",
  releaseDate: "2021-12-15",
  rating: 8,
  genres: [],
});

describe("RelatedTabs", () => {
  it("renders nothing when both sides are empty", () => {
    const { container } = render(
      <RelatedTabs mediaType="movie" similar={[]} recommended={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a plain titled grid, with no tabs, when only similar has items", () => {
    render(<RelatedTabs mediaType="movie" similar={[item(1, "Alpha")]} recommended={[]} />);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText("Similar Movies")).toBeInTheDocument();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
  });

  it("renders a plain titled grid, with no tabs, when only recommended has items", () => {
    render(<RelatedTabs mediaType="tv" similar={[]} recommended={[item(2, "Beta")]} />);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText("Recommended Tv Shows")).toBeInTheDocument();
  });

  it("renders both tabs with Similar selected first when both sides have items", () => {
    render(
      <RelatedTabs mediaType="movie" similar={[item(1, "Alpha")]} recommended={[item(2, "Beta")]} />,
    );
    expect(screen.getByRole("tab", { name: "Similar" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Recommended" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    expect(screen.getByText("Alpha")).toBeInTheDocument();
  });

  it("switches to the recommended grid when the Recommended tab is pressed", () => {
    render(
      <RelatedTabs mediaType="movie" similar={[item(1, "Alpha")]} recommended={[item(2, "Beta")]} />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Recommended" }));
    expect(screen.getByRole("tab", { name: "Recommended" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Beta")).toBeInTheDocument();
  });

  it("shows at most four cards per side, matching the grid it replaces", () => {
    const many = Array.from({ length: 9 }, (_, i) => item(i + 1, `Title ${i + 1}`));
    render(<RelatedTabs mediaType="movie" similar={many} recommended={[]} />);
    expect(screen.getByText("Title 4")).toBeInTheDocument();
    expect(screen.queryByText("Title 5")).toBeNull();
  });
});
