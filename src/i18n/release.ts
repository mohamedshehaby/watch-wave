/**
 * The one switch for the Arabic site. While it is false, `/ar/*` is still served (so it can be
 * built and tested) but nothing leads to it: the language link renders nothing, the sitemap lists
 * English only, no page names an Arabic alternate (hreflang, canonical, og:locale) and every `/ar`
 * page says `noindex, nofollow`. Flip it to true in the commit that releases Arabic.
 */
export const ARABIC_RELEASED = false;
