const createNextIntlPlugin = require("next-intl/plugin");

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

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
    const sharedList = [noReferrer, { key: "X-Robots-Tag", value: "noindex, nofollow" }];
    // Headers match the URL as requested (before the locale rewrite below), so Arabic needs its own rules.
    return [
      { source: "/auth/reset", headers: [noReferrer] },
      { source: "/auth/verify", headers: [noReferrer] },
      { source: "/l/:token", headers: sharedList },
      { source: "/u/:token", headers: sharedList },
      { source: "/ar/auth/reset", headers: [noReferrer] },
      { source: "/ar/auth/verify", headers: [noReferrer] },
      { source: "/ar/l/:token", headers: sharedList },
      { source: "/ar/u/:token", headers: sharedList },
    ];
  },

  // English has no URL prefix, but every page lives under `src/app/[locale]`. These two rules are the
  // whole of the locale routing (there is no proxy.ts): an unprefixed path is served by the `en`
  // segment, and nothing else changes about an English response. Left alone: `/ar/...`, `/en/...`
  // (redirected below), `/api/...`, `/cal/...`, `/tuner/...`, `/_next/...` and anything with a file extension
  // (sitemap.xml, robots.txt, favicon.ico, public files). Also left alone: the literal `/[locale]/...`.
  // A server action posted to a page whose bundle lacks it (a read still in flight while the visitor
  // navigates) is forwarded by Next to the first page that has it, by that page's route pattern,
  // e.g. `/[locale]/favorites`. Rewritten to `/en/[locale]/favorites` it landed on the catch-all
  // page and failed with "Failed to find Server Action" (404).
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/en" },
        {
          source: "/:path((?!en(?:/|$)|ar(?:/|$)|\\[locale\\](?:/|$)|api(?:/|$)|cal(?:/|$)|tuner(?:/|$)|_next/|_vercel/|.*\\..*).*)",
          destination: "/en/:path",
        },
        // Tuner's embed build is static files in public/tuner (see its README); this is its document.
        // Matches `/tuner/` too. Links use `/tuner/` (`paths.tuner()`), the service worker's scope.
        { source: "/tuner", destination: "/tuner/index.html" },
      ],
    };
  },

  // `/en/...` would otherwise be a second URL for every English page.
  async redirects() {
    return [
      // Next's own trailing-slash redirect is off (`skipTrailingSlashRedirect` below) so that `/tuner/`
      // survives; this puts it back for every other path. The first character is never a slash or
      // backslash, so `//host/` cannot become a redirect to another site.
      { source: "/:path((?!tuner/$)[^/\\\\].*)/", destination: "/:path", permanent: true },
      { source: "/en", destination: "/", permanent: true },
      { source: "/en/:path*", destination: "/:path*", permanent: true },
    ];
  },

  // Tuner's service worker and manifest are scoped to `/tuner/`, which Next would redirect to `/tuner`.
  skipTrailingSlashRedirect: true,

  logging: {
    // Off: `next dev` would print every server action's arguments, i.e. the text of private notes.
    serverFunctions: false,
    fetches: {
      fullUrl: true,
    },
  },
};

module.exports = withNextIntl(nextConfig);
