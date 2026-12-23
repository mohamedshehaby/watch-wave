import type { ReactNode } from "react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Swiper from "@/components/Swiper";
import type { MediaSummary } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("swiper/modules", () => ({ A11y: {}, Autoplay: {}, EffectCoverflow: {} }));

// Swiper's own autoplay, reduced to what the carousel drives: it starts on init, as the real one does.
const autoplay = {
  running: true,
  start: vi.fn(() => { autoplay.running = true; return true; }),
  stop: vi.fn(() => { autoplay.running = false; return true; }),
};
vi.mock("swiper/react", () => ({
  Swiper: ({ children, onSwiper }: { children: ReactNode; onSwiper: (swiper: unknown) => void }) => {
    useEffect(() => onSwiper({ autoplay, destroyed: false }), [onSwiper]);
    return <div>{children}</div>;
  },
  SwiperSlide: ({ children }: { children: ReactNode }) => <div className="swiper-slide">{children}</div>,
}));

const reduceMotion = (reduce: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: reduce, addEventListener: () => {}, removeEventListener: () => {} }));

const media = (id: number): MediaSummary => ({
  mediaType: "movie", id, title: `Movie ${id}`, overview: "", posterPath: null,
  backdropPath: `/b${id}.jpg`, releaseDate: "2024-05-01", rating: 7, genres: [],
});

afterEach(() => {
  autoplay.running = true;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Swiper", () => {
  it("links every slide to its title", () => {
    reduceMotion(false);
    render(<Swiper medias={[media(1), media(2)]} />);
    expect(screen.getByRole("link", { name: "Movie 1" })).toHaveAttribute("href", "/movies/1");
    expect(screen.getByRole("link", { name: "Movie 2" })).toHaveAttribute("href", "/movies/2");
  });

  it("plays by default and the button pauses and resumes it", () => {
    reduceMotion(false);
    render(<Swiper medias={[media(1)]} />);
    expect(autoplay.stop).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Pause the slideshow" }));
    expect(autoplay.stop).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Play the slideshow" }));
    expect(autoplay.start).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Pause the slideshow" })).toBeInTheDocument();
  });

  it("does not autoplay for a visitor who asked for reduced motion, until they press play", () => {
    reduceMotion(true);
    render(<Swiper medias={[media(1)]} />);
    expect(autoplay.stop).toHaveBeenCalledTimes(1);
    expect(autoplay.running).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Play the slideshow" }));
    expect(autoplay.running).toBe(true);
  });

  it("holds while the keyboard is on a slide's link, and not while it is on the button", () => {
    reduceMotion(false);
    render(<Swiper medias={[media(1)]} />);
    fireEvent.focus(screen.getByRole("button", { name: "Pause the slideshow" }));
    expect(autoplay.running).toBe(true);
    fireEvent.focus(screen.getByRole("link", { name: "Movie 1" }));
    expect(autoplay.running).toBe(false);
    // Held, not paused by choice: the button still offers "Pause".
    expect(screen.getByRole("button", { name: "Pause the slideshow" })).toBeInTheDocument();
    fireEvent.blur(screen.getByRole("link", { name: "Movie 1" }));
    expect(autoplay.running).toBe(true);
  });
});
