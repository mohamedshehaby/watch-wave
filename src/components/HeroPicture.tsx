"use client";

import { useState } from "react";
import { preload } from "react-dom";
import { getImageProps } from "next/image";

// Tailwind's `md`. The file is chosen by viewport width, not pixel density: a "780w, 1280w" srcset would
// hand a 3x phone the large file again.
const WIDE = "(min-width: 768px)";
const NARROW = `not all and ${WIDE}`; // every other screen, so exactly one of the two always applies

interface HeroPictureProps {
  /** The file for screens narrower than 768px. */
  narrow: string;
  /** The file for every other screen. */
  wide: string;
  alt: string;
  className?: string;
  /** The page's first picture (a detail hero, the carousel's first slide): preloaded, not lazy. */
  priority?: boolean;
}

/**
 * A picture that fills its positioned parent, with a smaller TMDB file for phones. next/image drops
 * srcSet when images are unoptimized, so this is the <img> it would render, put in a <picture> by hand.
 * `unoptimized` is repeated here: both files are TMDB's, whatever next.config.js says.
 *
 * Both files are <source>s and the <img> has no `src`: React builds an element before it puts it in its
 * parent, and Safari starts loading an <img>'s `src` at once, so on a client-side navigation a `src`
 * would be downloaded next to the <source> the <picture> then picks.
 *
 * A Client Component on purpose, like next/image's own: called from a Server Component, `preload` would
 * travel in the page's RSC payload, and Next reads that payload when it only prefetches a link (the
 * episode page's previous and next links), so the browser downloaded the still of a page nobody opened.
 */
function HeroPicture({ narrow, wide, alt, className, priority = false }: HeroPictureProps) {
  const [failed, setFailed] = useState(false);
  const { props } = getImageProps({
    fill: true,
    unoptimized: true,
    src: narrow,
    alt,
    className,
    ...(priority ? { loading: "eager", fetchPriority: "high" } : { loading: "lazy" }),
  });
  // What next/image's `preload` did, once per file: each behind its media query, so the browser fetches
  // early only the file the <picture> will use, never both.
  if (priority) {
    preload(narrow, { as: "image", fetchPriority: "high", media: NARROW });
    preload(wide, { as: "image", fetchPriority: "high", media: WIDE });
  }

  return (
    // `contents`: the <picture> must not become a box of its own (a flex item of Billboard's column).
    <picture className="contents">
      <source media={WIDE} srcSet={wide} />
      <source srcSet={narrow} />
      {/* `alt` is in `props` already; the lint rule cannot see inside a spread. */}
      {/* getImageProps hides the alt text (`color: transparent`); like next/image's own component, show
          it once the file has failed to load. An error before hydration is missed, as it was there. */}
      <img
        {...props}
        src={undefined}
        alt={alt}
        onError={() => setFailed(true)}
        style={failed ? { ...props.style, color: undefined } : props.style}
      />
    </picture>
  );
}

export default HeroPicture;
