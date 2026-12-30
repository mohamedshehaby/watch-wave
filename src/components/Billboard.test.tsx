import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Billboard from "@/components/Billboard";
import type { MediaSummary } from "@/lib/types";

const TMDB = "https://image.tmdb.org/t/p";

/**
 * The preloads React put in <head> for one backdrop: [href, media, fetchpriority]. React never takes a
 * preload back out, so each test that reads them uses a backdrop of its own.
 */
const preloads = (backdropPath: string) =>
  Array.from(document.head.querySelectorAll(`link[rel="preload"][as="image"][href$="${backdropPath}"]`), (link) => [
    link.getAttribute("href"),
    link.getAttribute("media"),
    link.getAttribute("fetchpriority"),
  ]);

const media: MediaSummary = {
  mediaType: "movie", id: 42, title: "Test Movie", overview: "Short.", posterPath: null,
  backdropPath: "/back.jpg", releaseDate: "2024-05-01", rating: 7, genres: ["Action"],
};

describe("Billboard", () => {
  it("is a real link to the title's page when it is a carousel slide", () => {
    render(<Billboard media={media} href="/movies/42" />);
    const link = screen.getByRole("link", { name: "Test Movie" });
    expect(link).toHaveAttribute("href", "/movies/42");
    // A sibling over the slide, never a wrapper: nothing is nested inside the anchor.
    expect(link).toBeEmptyDOMElement();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("says on a slide whether the title is a movie or a series, and not on the title's own page", () => {
    const { rerender } = render(<Billboard media={media} href="/movies/42" />);
    expect(screen.getByText("Movie")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Test Movie" })).toHaveAccessibleDescription("Movie");
    rerender(<Billboard media={{ ...media, mediaType: "tv" }} href="/series/42" />);
    expect(screen.getByRole("link", { name: "Test Movie" })).toHaveAccessibleDescription("Series");
    rerender(<Billboard media={media} titleAs="h1" />);
    expect(screen.queryByText("Movie")).not.toBeInTheDocument();
  });

  it("is not a link on the title's own page, where the title is the page's h1", () => {
    render(<Billboard media={media} titleAs="h1" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Test Movie" })).toBeInTheDocument();
  });

  it("renders a title whose overview TMDB sent as null", () => {
    render(<Billboard media={{ ...media, overview: null as unknown as string }} />);
    expect(screen.getByText("Test Movie")).toBeInTheDocument();
  });

  it("adds an ellipsis only to an overview it cut", () => {
    const { rerender } = render(<Billboard media={media} />);
    expect(screen.getByText("Short.")).toBeInTheDocument();
    rerender(<Billboard media={{ ...media, overview: "" }} />);
    expect(screen.queryByText("...")).not.toBeInTheDocument();
    rerender(<Billboard media={{ ...media, overview: "x".repeat(201) }} />);
    expect(screen.getByText("x".repeat(200) + "...")).toBeInTheDocument();
  });

  it("gives narrow screens TMDB's 780px backdrop and wider ones the 1280px one, lazily, never the original", () => {
    const { container } = render(<Billboard media={media} />);
    const image = screen.getByRole("img", { name: "Test Movie" });
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).not.toHaveAttribute("fetchpriority");
    // The size is chosen by viewport width alone (a width-descriptor srcset would follow pixel density):
    // the first <source> that applies wins, and the second always applies.
    const sources = Array.from(container.querySelectorAll("picture > source"), (source) => [
      source.getAttribute("media"),
      source.getAttribute("srcset"),
    ]);
    expect(sources).toEqual([
      ["(min-width: 768px)", `${TMDB}/w1280/back.jpg`],
      [null, `${TMDB}/w780/back.jpg`],
    ]);
    // No file on the <img> itself: Safari would download it before the <img> is inside its <picture>.
    expect(image).not.toHaveAttribute("src");
    expect(image).not.toHaveAttribute("srcset");
    expect(container.innerHTML).not.toContain("/original/");
    expect(preloads("/back.jpg")).toEqual([]);
  });

  it("shows the alt text of a backdrop that failed to load", () => {
    render(<Billboard media={media} />);
    const image = screen.getByRole("img", { name: "Test Movie" });
    // next/image's props hide the alt text while the file loads.
    expect(image.style.color).toBe("transparent");
    fireEvent.error(image);
    expect(image.style.color).toBe("");
  });

  it("preloads, when it is the page's first picture, each size only for the screens that show it", () => {
    render(<Billboard media={{ ...media, backdropPath: "/first.jpg" }} priority />);
    const image = screen.getByRole("img", { name: "Test Movie" });
    expect(image).not.toHaveAttribute("src");
    expect(image).toHaveAttribute("fetchpriority", "high");
    expect(image).toHaveAttribute("loading", "eager");
    // Complementary media queries: a browser fetches one of the two, the one the <picture> then uses.
    expect(preloads("/first.jpg")).toEqual([
      [`${TMDB}/w780/first.jpg`, "not all and (min-width: 768px)", "high"],
      [`${TMDB}/w1280/first.jpg`, "(min-width: 768px)", "high"],
    ]);
  });

  it("draws its picture with a Client Component, so prefetching a page never downloads its hero", () => {
    // In a Server Component the two preloads travel in the page's RSC payload, which Next also reads when it
    // only prefetches a link: the episode page's "next" link then downloaded the next episode's still.
    expect(readFileSync("src/components/HeroPicture.tsx", "utf8")).toMatch(/^"use client";/);
  });

  it("renders no picture and no preload for a title without a backdrop", () => {
    const count = () => document.head.querySelectorAll('link[rel="preload"][as="image"]').length;
    const before = count();
    const { container } = render(<Billboard media={{ ...media, backdropPath: null }} priority />);
    expect(container.querySelector("picture")).toBeNull();
    expect(count()).toBe(before);
  });
});
