/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    TMBD_IMAGE_BASE_URL: process.env.TMBD_IMAGE_BASE_URL,
  },

  images: {
    unoptimized: true,
    // remotePatterns: [
    //   {
    //     protocol: "https",
    //     hostname: "image.tmdb.org",
    //     port: "",
    //     pathname: "/t/p/**",
    //   },
    // ],
  },

  // These URLs carry a single-use token: never leak it in a Referer (the pages also set the meta tag).
  async headers() {
    return ["/auth/reset", "/auth/verify"].map((source) => ({
      source,
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }));
  },

  logging: {
    fetches: {
      fullUrl: true,
    },
  },
};

module.exports = nextConfig;
