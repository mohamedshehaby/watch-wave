type ImagePath = string | null | undefined;

function imageBase() {
  const base = process.env.TMBD_IMAGE_BASE_URL;
  if (!base) throw new Error("TMBD_IMAGE_BASE_URL is not set");
  return base.replace(/\/$/, "");
}

function build(path: ImagePath, size: string) {
  if (!path) return null;
  return `${imageBase()}/${size}${path.startsWith("/") ? path : `/${path}`}`;
}

export const posterUrl = (path: ImagePath, size: "w342" | "w500" | "original" = "w500") => build(path, size);
export const backdropUrl = (path: ImagePath, size: "w500" | "w780" | "w1280" | "original" = "original") => build(path, size);
export const profileUrl = (path: ImagePath, size: "w185" | "h632" | "original" = "w185") => build(path, size);
export const stillUrl = (path: ImagePath, size: "w300" | "original" = "w300") => build(path, size);
export const logoUrl = (path: ImagePath, size: "w92" | "w185" | "original" = "w92") => build(path, size);
