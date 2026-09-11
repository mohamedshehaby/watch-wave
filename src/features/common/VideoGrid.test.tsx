import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import VideoGrid from "@/features/common/VideoGrid";
import type { Video } from "@/lib/types/common";

vi.mock("@/features/common/VideoItem", () => ({
  default: ({ video }: { video: { name: string } }) => <div data-testid="video">{video.name}</div>,
}));

const video = (over: Partial<Video>): Video => ({
  id: "1", key: "k", name: "Trailer 1", site: "YouTube", type: "Trailer", official: true, publishedAt: "", ...over,
});

describe("VideoGrid", () => {
  it("shows the empty message when there are no videos", () => {
    render(<VideoGrid videos={[]} />);
    expect(screen.getByText(/No trailers available/)).toBeInTheDocument();
  });

  it("renders only YouTube trailers and teasers", () => {
    render(
      <VideoGrid
        videos={[
          video({ id: "1", name: "Trailer 1" }),
          video({ id: "2", name: "Teaser 2", type: "Teaser" }),
          video({ id: "3", name: "Clip 3", type: "Clip" }),
          video({ id: "4", name: "Vimeo 4", site: "Vimeo" }),
        ]}
      />,
    );
    expect(screen.getAllByTestId("video").map((n) => n.textContent)).toEqual(["Trailer 1", "Teaser 2"]);
  });
});
