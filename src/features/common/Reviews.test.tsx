import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Reviews from "@/features/common/Reviews";
import type { Review } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const review = (over: Partial<Review> = {}): Review => ({
  id: "1", author: "Jane Doe", avatarPath: null, rating: 8,
  content: "Great movie.", createdAt: "2021-12-24", url: "https://example.com/r/1",
  ...over,
});

describe("Reviews", () => {
  it("renders nothing when there are no reviews", () => {
    const { container } = render(<Reviews reviews={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a card with author, rating, formatted date and content", () => {
    render(<Reviews reviews={[review({})]} />);
    expect(screen.getByRole("heading", { name: "Reviews" })).toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("8.0")).toBeInTheDocument();
    expect(screen.getByText("December 24, 2021")).toBeInTheDocument();
    expect(screen.getByText("Great movie.")).toBeInTheDocument();
  });

  it("caps the list at 5 even when more are given", () => {
    const many = Array.from({ length: 7 }, (_, i) => review({ id: String(i), author: `Author ${i}` }));
    render(<Reviews reviews={many} />);
    expect(screen.getAllByText(/^Author \d$/)).toHaveLength(5);
  });

  it("shows initials without an avatar, and an image with one", () => {
    render(
      <Reviews reviews={[
        review({ id: "1", author: "Jane Doe", avatarPath: null }),
        review({ id: "2", author: "John Roe", avatarPath: "/a.jpg" }),
      ]} />,
    );
    expect(screen.getByText("JD")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "John Roe" })).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/w185/a.jpg",
    );
  });

  it("uses an absolute avatar URL directly, without routing it through the TMDB image base", () => {
    render(
      <Reviews reviews={[review({ author: "Gravatar User", avatarPath: "https://secure.gravatar.com/avatar/x.jpg" })]} />,
    );
    expect(screen.getByRole("img", { name: "Gravatar User" })).toHaveAttribute(
      "src", "https://secure.gravatar.com/avatar/x.jpg",
    );
  });

  it("hides the rating badge when a review has no rating", () => {
    render(<Reviews reviews={[review({ rating: null })]} />);
    expect(screen.queryByText(/^\d\.\d$/)).not.toBeInTheDocument();
  });

  it("expands long content through a Read more toggle", () => {
    const long = "a".repeat(700);
    render(<Reviews reviews={[review({ content: long })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Read more" }));
    expect(screen.getByText(long)).toBeInTheDocument();
  });
});
