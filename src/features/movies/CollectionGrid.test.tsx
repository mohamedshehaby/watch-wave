import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import CollectionGrid from "@/features/movies/CollectionGrid";
import type { Collection } from "@/lib/types";

// Signed out: no seen marks, and no QueryClient needed.
vi.mock("@/features/library/useSeenKeys", () => ({ useSeenKeys: () => undefined }));
vi.mock("@/features/media/MediaCard", () => ({
  default: ({ media }: { media: { title: string } }) => <div data-testid="card">{media.title}</div>,
}));

const part = (id: number, title: string): Collection["parts"][number] => ({
  mediaType: "movie", id, title, overview: "", posterPath: null, backdropPath: null,
  releaseDate: "2020-01-01", rating: 7, genres: [],
});

const collection: Collection = {
  id: 531241, name: "Spider-Man (MCU) Collection", overview: "", posterPath: null, backdropPath: null,
  parts: [part(1, "Homecoming"), part(2, "Far From Home"), part(3, "No Way Home")],
};

describe("CollectionGrid", () => {
  it("renders nothing when there are no parts", () => {
    const { container } = render(<CollectionGrid collection={{ ...collection, parts: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a #collection section headed by the collection name with one card per part", () => {
    render(<CollectionGrid collection={collection} />);
    expect(screen.getByRole("heading", { name: "Spider-Man (MCU) Collection" })).toBeInTheDocument();
    expect(document.getElementById("collection")).not.toBeNull();
    expect(screen.getAllByTestId("card")).toHaveLength(3);
  });
});
