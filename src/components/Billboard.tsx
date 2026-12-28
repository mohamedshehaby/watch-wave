import React from "react";
import { preload } from "react-dom";
import type { MediaSummary } from "@/lib/types";
import { getImageProps } from "next/image";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { backdropUrl } from "@/lib/tmdb/images";

interface BillboardProps {
  media: MediaSummary;
  className?: string;
  /** A carousel slide passes the title's page; a detail hero, which is that page, passes nothing. */
  href?: string;
  /** False takes the link out of the Tab order (a slide that is not the one on show); it stays clickable. */
  tabbable?: boolean;
  /** The page's own hero passes "h1"; a slide's title stays a paragraph. */
  titleAs?: "h1" | "p";
  /** The page's first picture (a detail hero, the carousel's first slide): preloaded, not lazy. */
  priority?: boolean;
}

const OVERVIEW_MAX = 200;

// Tailwind's `md`. Narrower screens get TMDB's w780 backdrop, the rest w1280; never the original (often
// 3840 wide). Chosen by viewport width, not pixel density: a "780w, 1280w" srcset would hand a 3x phone
// the large file again.
const WIDE = "(min-width: 768px)";
const NARROW = `not all and ${WIDE}`; // every other screen, so exactly one of the two always applies

function Billboard({ media, className, href, titleAs: Title = "p", priority = false, tabbable = true }: BillboardProps) {
  const overview = media.overview ?? ""; // TMDB sends null for some titles, whatever the type says
  const narrow = backdropUrl(media.backdropPath, "w780");
  const wide = backdropUrl(media.backdropPath, "w1280");
  // next/image drops srcSet when images are unoptimized, so this is the <img> it would render, put in a
  // <picture> by hand. `unoptimized` is repeated here: both files are TMDB's, whatever next.config.js says.
  const image =
    narrow &&
    getImageProps({
      fill: true,
      unoptimized: true,
      src: narrow,
      alt: media.title,
      className: "object-cover brightness-75 ",
      ...(priority ? { loading: "eager", fetchPriority: "high" } : { loading: "lazy" }),
    }).props;
  // What next/image's `preload` did, once per size: each behind its media query, so the browser fetches
  // early only the file the <picture> will use, never both.
  if (priority && narrow && wide) {
    preload(narrow, { as: "image", fetchPriority: "high", media: NARROW });
    preload(wide, { as: "image", fetchPriority: "high", media: WIDE });
  }

  return (
    <div
      className={cn(
        className,
        "relative h-[80dvh]  flex flex-col justify-between in-[.light]:bg-zinc-900",
      )}
    >
      <Title className=" z-10 ps-4 md:ps-16  mt-4 mt:pl-16  text-white text-1xl md:text-5xl h-full w-[50%] lg:text-6xl font-bold drop-shadow-xl">
        {media.title}
      </Title>
      {image && wide && (
        // `contents`: the <picture> must not become a flex item of the column.
        <picture className="contents">
          <source media={WIDE} srcSet={wide} />
          {/* `alt` is in `image` already; the lint rule cannot see inside a spread. */}
          <img {...image} alt={media.title} />
        </picture>
      )}

      <div className=" items-center flex flex-col-reverse lg:flex-row gap-2 lg:gap-8  backdrop-blur-3xl backdrop-saturate-[180%] bottom-0 bg-[#282828]/50 blur-img w-full py-1 lg:py-4 pt-2 lg:pt-8  ps-4 md:ps-16 ">
        <div className="text-center lg:text-start">
          <p className="text-white text-xs  lg:text-base w-full lg:w-[80%] drop-shadow-xl">
            {overview.length > OVERVIEW_MAX ? overview.substring(0, OVERVIEW_MAX) + "..." : overview}
          </p>
          {media.genres.map((genre, index) => (
            <span
              key={`${genre}-${index}`}
              className="text-xs me-2 text-white/60"
            >{`${genre}`}</span>
          ))}
          <span className="text-xs me-2 text-white/60">
            {media.releaseDate.slice(0, 4)}
          </span>
        </div>
      </div>
      {/*
        The whole slide is the link, as a sibling over its content (MediaCard's pattern), so nothing
        interactive is ever nested in it. Not prefetched: the target is a cached page, and a carousel
        of 20 would otherwise build 20 of them. Not draggable, so a mouse drag swipes the carousel
        instead of dragging a link.
      */}
      {href && (
        <Link
          href={href}
          prefetch={false}
          draggable={false}
          tabIndex={tabbable ? 0 : -1}
          aria-label={media.title}
          className="absolute inset-0 z-[15] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-white"
        />
      )}
    </div>
  );
}

export default Billboard;
