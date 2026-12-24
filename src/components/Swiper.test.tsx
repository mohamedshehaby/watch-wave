import type { ReactNode } from "react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import Swiper from "@/components/Swiper";
import type { MediaSummary } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));
vi.mock("swiper/modules", () => ({ A11y: {}, Autoplay: {}, EffectCoverflow: {} }));

// Swiper's own autoplay, reduced to what the carousel drives: it starts on init, as the real one does.
const slideNext = vi.fn(() => true);
const slidePrev = vi.fn(() => true);
let emitRealIndex: (realIndex: number) => void = () => {};
const autoplay = {
  running: true,
  start: vi.fn(() => { autoplay.running = true; return true; }),
  stop: vi.fn(() => { autoplay.running = false; return true; }),
};
const instance = { autoplay, destroyed: false, slideNext, slidePrev };
vi.mock("swiper/react", () => ({
  Swiper: ({ children, onSwiper, onRealIndexChange }: {
    children: ReactNode; onSwiper: (swiper: unknown) => void; onRealIndexChange: (swiper: unknown) => void;
  }) => {
    useEffect(() => {
      emitRealIndex = (realIndex) => onRealIndexChange({ realIndex });
    });
    useEffect(() => onSwiper(instance), [onSwiper]);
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

  it("keeps one slide in the Tab order and moves it, with the focus, on the arrow keys", () => {
    reduceMotion(false);
    render(<Swiper medias={[media(1), media(2)]} />);
    const first = screen.getByRole("link", { name: "Movie 1" });
    const second = screen.getByRole("link", { name: "Movie 2" });
    expect(first).toHaveAttribute("tabindex", "0");
    expect(second).toHaveAttribute("tabindex", "-1");

    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(slideNext).toHaveBeenCalledTimes(1);
    act(() => emitRealIndex(1));
    expect(second).toHaveAttribute("tabindex", "0");
    expect(first).toHaveAttribute("tabindex", "-1");
    expect(second).toHaveFocus();

    fireEvent.keyDown(second, { key: "ArrowLeft" });
    expect(slidePrev).toHaveBeenCalledTimes(1);
  });

  it("does not pull the focus onto a slide when autoplay moves on", () => {
    reduceMotion(false);
    render(<Swiper medias={[media(1), media(2)]} />);
    const button = screen.getByRole("button", { name: "Pause the slideshow" });
    button.focus();
    act(() => emitRealIndex(1));
    expect(button).toHaveFocus();
  });

  it("does not wait to pull the focus back after an arrow key that Swiper refused", () => {
    reduceMotion(false);
    render(<Swiper medias={[media(1), media(2)]} />);
    const first = screen.getByRole("link", { name: "Movie 1" });
    const button = screen.getByRole("button", { name: "Pause the slideshow" });
    first.focus();
    // Mid-transition (a second press, a held key) Swiper does not move and answers false.
    slideNext.mockReturnValueOnce(false);
    fireEvent.keyDown(first, { key: "ArrowRight" });
    button.focus();
    act(() => emitRealIndex(1));
    expect(button).toHaveFocus();
  });

  it("leaves the focus alone when it has left the carousel before the slide changes", () => {
    reduceMotion(false);
    render(
      <>
        <Swiper medias={[media(1), media(2)]} />
        <button type="button">See All</button>
      </>,
    );
    const first = screen.getByRole("link", { name: "Movie 1" });
    const outside = screen.getByRole("button", { name: "See All" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    outside.focus();
    act(() => emitRealIndex(1));
    expect(outside).toHaveFocus();
  });
});
