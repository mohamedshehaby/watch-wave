type ImagePath = string | null | undefined;

const DEFAULT_IMAGE_BASE = "https://image.tmdb.org/t/p";

// Read at call time so both the server and the client bundle (via next.config.js env) resolve it; the default keeps client components working when the var is absent.
function imageBase() {
  return (process.env.TMBD_IMAGE_BASE_URL || DEFAULT_IMAGE_BASE).replace(/\/$/, "");
}

function build(path: ImagePath, size: string) {
  if (!path) return null;
  return `${imageBase()}/${size}${path.startsWith("/") ? path : `/${path}`}`;
}

export const posterUrl = (path: ImagePath, size: "w92" | "w342" | "w500" | "original" = "w500") => build(path, size);
export const backdropUrl = (path: ImagePath, size: "w500" | "w780" | "w1280" | "original" = "original") => build(path, size);
export const profileUrl = (path: ImagePath, size: "w185" | "h632" | "original" = "w185") => build(path, size);
// w1280 is not among TMDB's listed still sizes (w92, w185, w300, original), but its image host serves it for
// stills all the same, as it serves the w500 backdrops above (checked on 40 stills of 10 series, 2026-12-29).
export const stillUrl = (path: ImagePath, size: "w300" | "w1280" | "original" = "w300") => build(path, size);
export const logoUrl = (path: ImagePath, size: "w92" | "w185" | "original" = "w92") => build(path, size);
