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

  // These URLs carry a token: never leak it in a Referer (the pages also set the meta tag). A shared
  // list's link is also kept out of search results, though not out of robots.txt, so chat previews work.
  async headers() {
    const noReferrer = { key: "Referrer-Policy", value: "no-referrer" };
    return [
      { source: "/auth/reset", headers: [noReferrer] },
      { source: "/auth/verify", headers: [noReferrer] },
      { source: "/l/:token", headers: [noReferrer, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },

  logging: {
    // Off: `next dev` would print every server action's arguments, i.e. the text of private notes.
    serverFunctions: false,
    fetches: {
      fullUrl: true,
    },
  },
};

module.exports = nextConfig;
