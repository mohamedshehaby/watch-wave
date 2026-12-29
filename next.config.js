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

  // Security headers for every response, then the token URLs' stricter rules. Static on purpose: a
  // script-restricting CSP needs a nonce per request, which would undo the cached pages (and there is no
  // proxy to set one). `frame-ancestors`/`X-Frame-Options` stop other sites framing the account page's
  // one-click switches. Permissions-Policy denies only what nothing here uses: the YouTube embed is
  // delegated autoplay, encrypted-media, picture-in-picture and fullscreen, and Tuner uses the last two.
  // The token URLs carry a token: never leak it in a Referer (the pages also set the meta tag). A shared
  // list's link is also kept out of search results, though not out of robots.txt, so chat previews work.
  // The unsubscribe link carries a user id and its signature: kept out of indexes too, and its Referer goes
  // to this origin only. `same-origin`, not `no-referrer`: under `no-referrer` a browser sends `Origin: null`
  // with a plain form post, Next refuses a server action whose Origin is not the host, and the page's one
  // button would answer 500 before hydration and without JavaScript. The password-reset page posts a form
  // too, so it sends `same-origin` for the same reason; the verify page has no form and keeps `no-referrer`.
  async headers() {
    const noReferrer = { key: "Referrer-Policy", value: "no-referrer" };
    const noIndex = { key: "X-Robots-Tag", value: "noindex, nofollow" };
    const sharedList = [noReferrer, noIndex];
    const sameOrigin = { key: "Referrer-Policy", value: "same-origin" };
    const unsubscribe = [sameOrigin, noIndex];
    // Headers match the URL as requested (before the locale rewrite below), so Arabic needs its own rules.
    // When two rules set one key the later rule wins, so the two site-wide rules stay first.
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
      // Not on the calendar feed or Tuner's relay: their handlers set their own Referrer-Policy, nosniff and
      // (the relay) a sandbox CSP, and which side wins a same-key clash is the host's choice, not ours.
      {
        source: "/:path((?!cal/|api/tuner/proxy(?:/|$)).*)",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      { source: "/auth/reset", headers: [sameOrigin] },
      { source: "/auth/verify", headers: [noReferrer] },
      { source: "/l/:token", headers: sharedList },
      { source: "/u/:token", headers: sharedList },
      { source: "/unsubscribe", headers: unsubscribe },
      { source: "/ar/auth/reset", headers: [sameOrigin] },
      { source: "/ar/auth/verify", headers: [noReferrer] },
      { source: "/ar/l/:token", headers: sharedList },
      { source: "/ar/u/:token", headers: sharedList },
      { source: "/ar/unsubscribe", headers: unsubscribe },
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
