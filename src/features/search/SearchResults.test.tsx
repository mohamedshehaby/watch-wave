import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SearchResults from "@/features/search/SearchResults";
import type { SearchHit } from "@/lib/types";

// Signed out: no seen marks, and no QueryClient needed.
vi.mock("@/features/library/useSeenKeys", () => ({ useSeenKeys: () => undefined }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const movieHit: SearchHit = {
  kind: "movie", mediaType: "movie", id: 603, title: "The Matrix", overview: "",
  posterPath: null, backdropPath: "/m.jpg", releaseDate: "1999-03-30", rating: 8.2, genres: ["Action"],
};
const personHit: SearchHit = {
  kind: "person", id: 6384, name: "Keanu Reeves", profilePath: null,
  knownForDepartment: "Acting", knownFor: ["John Wick"],
};

describe("SearchResults", () => {
  it("shows a quoted empty state when there are no hits", () => {
    render(<SearchResults query="zzzzz" hits={[]} totalPages={1} />);
    // The query sits in a <bdi>, so the sentence is read off the paragraph.
    expect(screen.getByText("zzzzz").closest("p")).toHaveTextContent(/^No results for “zzzzz”$/);
    expect(screen.getByText("zzzzz").tagName).toBe("BDI");
  });

  it("renders a MediaCard for a movie/tv hit, a PersonCard for a person hit, and pagination", () => {
    render(<SearchResults query="matrix" hits={[movieHit, personHit]} totalPages={3} />);
    expect(screen.getByText("The Matrix")).toBeInTheDocument();
    expect(screen.getByText("Keanu Reeves")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "next page button" })).toBeInTheDocument();
  });
});
