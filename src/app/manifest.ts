import type { MetadataRoute } from "next";

// Served at /manifest.webmanifest. The PNGs are full-bleed squares with the
// mark at 80%, inside the maskable safe zone, so one file serves both purposes.
export default function manifest(): MetadataRoute.Manifest {
  const sizes = ["192x192", "512x512"] as const;
  return {
    name: "Watch Wave",
    short_name: "Watch Wave",
    description: "Track the movies and TV shows you watch.",
    start_url: "/",
    display: "standalone",
    background_color: "#18181b",
    theme_color: "#18181b",
    icons: (["any", "maskable"] as const).flatMap((purpose) =>
      sizes.map((size) => ({
        src: `/icons/icon-${size.split("x")[0]}.png`,
        sizes: size,
        type: "image/png",
        purpose,
      })),
    ),
  };
}
