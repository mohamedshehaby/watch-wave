import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
const gate = vi.hoisted(() => ({ released: true }));
vi.mock("@/i18n/release", () => ({
  get ARABIC_RELEASED() {
    return gate.released;
  },
}));

import {
  buildMetadata,
  DEFAULT_DESCRIPTION,
  languageAlternates,
  localeRobots,
  metaDescription,
  SHARE_IMAGE_PATH,
  SHARE_IMAGE_SIZE,
  shareImage,
  SITE_NAME,
  siteUrl,
} from "@/lib/metadata";
import en from "../../messages/en/common.json";
import ar from "../../messages/ar/common.json";

afterEach(() => {
  vi.unstubAllEnvs();
  gate.released = true;
});

describe("buildMetadata", () => {
  it("suffixes the title with the site name", () => {
    expect(buildMetadata({ title: "Spider-Man" }).title).toBe("Spider-Man | Watch Wave");
    expect(SITE_NAME).toBe("Watch Wave");
  });

  it("falls back to the default description when none is given or it is blank", () => {
    expect(buildMetadata({ title: "X" }).description).toBe(DEFAULT_DESCRIPTION);
    expect(buildMetadata({ title: "X", description: "" }).description).toBe(DEFAULT_DESCRIPTION);
    expect(buildMetadata({ title: "X", description: "   " }).description).toBe(DEFAULT_DESCRIPTION);
    expect(buildMetadata({ title: "X", description: null }).description).toBe(DEFAULT_DESCRIPTION);
  });

  it("uses the given description when it has content", () => {
    expect(buildMetadata({ title: "X", description: "An overview." }).description).toBe(
      "An overview.",
    );
  });

  it("builds a w780 openGraph image from a TMDB backdrop path", () => {
    const meta = buildMetadata({ title: "X", image: "/back.jpg" });
    expect(meta.openGraph?.images).toEqual([
      { url: "https://image.tmdb.org/t/p/w780/back.jpg" },
    ]);
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("omits openGraph images and downgrades the twitter card when there is no backdrop", () => {
    const meta = buildMetadata({ title: "X", image: null });
    expect(meta.openGraph?.images).toBeUndefined();
    expect(meta.twitter).toMatchObject({ card: "summary" });
  });

  it("repeats the title and description into openGraph and twitter", () => {
    const meta = buildMetadata({ title: "X", description: "D" });
    expect(meta.openGraph).toMatchObject({
      title: "X | Watch Wave",
      description: "D",
      siteName: "Watch Wave",
      type: "website",
    });
    expect(meta.twitter).toMatchObject({ title: "X | Watch Wave", description: "D" });
  });
});

describe("siteUrl", () => {
  it("falls back to localhost when NEXT_PUBLIC_SITE_URL and the Vercel URL are unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(siteUrl()).toBe("http://localhost:3000");
  });

  it("falls back to Vercel's production URL over https when NEXT_PUBLIC_SITE_URL is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "watch-wave.vercel.app");
    expect(siteUrl()).toBe("https://watch-wave.vercel.app");
  });

  it("prefers NEXT_PUBLIC_SITE_URL over Vercel's production URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "watch-wave.vercel.app");
    expect(siteUrl()).toBe("https://watch-wave.example");
  });

  it("uses NEXT_PUBLIC_SITE_URL when set", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
    expect(siteUrl()).toBe("https://watch-wave.example");
  });

  it("strips a trailing slash so callers can always concatenate a path", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example/");
    expect(siteUrl()).toBe("https://watch-wave.example");
  });
});

describe("buildMetadata language versions", () => {
  it("adds nothing unless a path and a locale are given", () => {
    const meta = buildMetadata({ title: "Spider-Man" });
    expect(meta.alternates).toBeUndefined();
    expect(meta.openGraph).not.toHaveProperty("locale");
  });

  it("adds the canonical URL, hreflang alternates and og:locale", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
    const languages = {
      en: "https://watch-wave.example/movies/13",
      ar: "https://watch-wave.example/ar/movies/13",
      "x-default": "https://watch-wave.example/movies/13",
    };
    const en = buildMetadata({ title: "Forrest Gump", path: "/movies/13", locale: "en" });
    expect(en.alternates).toEqual({ canonical: languages.en, languages });
    expect(en.openGraph).toMatchObject({ locale: "en_US", alternateLocale: ["ar_AR"] });
    const ar = buildMetadata({ title: "Forrest Gump", path: "/movies/13", locale: "ar" });
    expect(ar.alternates).toEqual({ canonical: languages.ar, languages });
    expect(ar.openGraph).toMatchObject({ locale: "ar_AR", alternateLocale: ["en_US"] });
  });
});

describe("buildMetadata description on an Arabic page", () => {
  it("keeps a given description and leaves the English fallback out", () => {
    expect(buildMetadata({ title: "ملاحظاتك", locale: "ar" }).description).toBeUndefined();
    expect(buildMetadata({ title: "فيلم", description: " نبذة ", locale: "ar" }).description).toBe("نبذة");
    expect(buildMetadata({ title: "Notes", locale: "en" }).description).toBe(DEFAULT_DESCRIPTION);
  });
});

describe("before Arabic is released", () => {
  it("names no Arabic alternate anywhere", () => {
    gate.released = false;
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example");
    expect(languageAlternates("/movies/13")).toBeUndefined();
    for (const locale of ["en", "ar"]) {
      const meta = buildMetadata({ title: "Forrest Gump", path: "/movies/13", locale });
      expect(meta.alternates).toBeUndefined();
      expect(meta.openGraph).not.toHaveProperty("locale");
      expect(meta.openGraph).not.toHaveProperty("alternateLocale");
    }
  });

  it("keeps /ar out of search indexes, and never touches English", () => {
    gate.released = false;
    expect(localeRobots("ar")).toEqual({ index: false, follow: false });
    expect(localeRobots("en")).toBeUndefined();
    gate.released = true;
    expect(localeRobots("ar")).toBeUndefined();
    expect(localeRobots("en")).toBeUndefined();
  });
});

describe("metaDescription", () => {
  it("leaves a short text alone and collapses whitespace", () => {
    expect(metaDescription("  An\n\noverview.\t Two.  ")).toBe("An overview. Two.");
    expect(metaDescription("x".repeat(160))).toHaveLength(160);
  });

  it("cuts a long text at a word boundary, drops trailing punctuation and adds an ellipsis", () => {
    const long = `${"word ".repeat(30)}last, ${"tail ".repeat(20)}`;
    const out = metaDescription(long);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("…")).toBe(true);
    expect(out).toBe(`${"word ".repeat(30)}last…`);
  });

  it("cuts Arabic text between words too", () => {
    const long = "كلمة، ".repeat(60);
    const out = metaDescription(long);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("كلمة…")).toBe(true);
  });

  it("never splits a surrogate pair or a letter from its combining mark when there is no space", () => {
    const emoji = metaDescription("😀".repeat(200));
    expect(emoji.length).toBeLessThanOrEqual(160);
    expect(emoji).toBe(`${"😀".repeat(79)}…`);
    expect(emoji.isWellFormed()).toBe(true);
    const marks = metaDescription("e\u0301".repeat(200));
    expect(marks).toBe(`${"e\u0301".repeat(79)}…`);
  });

  it("is what buildMetadata applies to the description, openGraph and twitter", () => {
    const meta = buildMetadata({ title: "X", description: "biography ".repeat(400) });
    expect(meta.description!.length).toBeLessThanOrEqual(160);
    expect(meta.openGraph?.description).toBe(meta.description);
    expect(meta.twitter?.description).toBe(meta.description);
  });
});

describe("the site description", () => {
  it("is the English message, and both languages fit a meta description uncut", () => {
    expect(en.site.description).toBe(DEFAULT_DESCRIPTION);
    expect(metaDescription(en.site.description)).toBe(en.site.description);
    expect(metaDescription(ar.site.description)).toBe(ar.site.description);
  });
});

describe("the home page and portrait images", () => {
  it("uses the bare site name when no title is given", () => {
    const meta = buildMetadata({ description: "D", locale: "en", path: "/" });
    expect(meta.title).toBe("Watch Wave");
    expect(meta.openGraph).toMatchObject({ title: "Watch Wave", description: "D", siteName: "Watch Wave" });
  });

  it("shares a square image with a summary card, and prefers a backdrop when there is one", () => {
    const square = buildMetadata({ title: "X", squareImage: "https://img.test/p.jpg" });
    expect(square.openGraph?.images).toEqual([{ url: "https://img.test/p.jpg" }]);
    expect(square.twitter).toMatchObject({ card: "summary", images: ["https://img.test/p.jpg"] });
    const both = buildMetadata({ title: "X", image: "/b.jpg", squareImage: "https://img.test/p.jpg" });
    expect(both.openGraph?.images).toEqual([{ url: "https://image.tmdb.org/t/p/w780/b.jpg" }]);
    expect(buildMetadata({ title: "X", squareImage: null }).openGraph?.images).toBeUndefined();
  });

  it("shares a wide image of our own as a large card with its size; a backdrop still comes first", () => {
    const wideImage = { url: "https://site.test/share.png", width: 1200, height: 630 };
    const wide = buildMetadata({ wideImage });
    expect(wide.openGraph?.images).toEqual([wideImage]);
    expect(wide.twitter).toMatchObject({ card: "summary_large_image", images: [wideImage.url] });
    const overSquare = buildMetadata({ wideImage, squareImage: "https://img.test/p.jpg" });
    expect(overSquare.openGraph?.images).toEqual([wideImage]);
    expect(overSquare.twitter).toMatchObject({ card: "summary_large_image", images: [wideImage.url] });
    const underBackdrop = buildMetadata({ title: "X", image: "/b.jpg", wideImage });
    expect(underBackdrop.openGraph?.images).toEqual([{ url: "https://image.tmdb.org/t/p/w780/b.jpg" }]);
    expect(buildMetadata({ title: "X", wideImage: null }).twitter).toMatchObject({ card: "summary" });
  });
});

describe("the site's share image", () => {
  it("is one URL on the site's origin, never under a language prefix", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch-wave.example/");
    expect(shareImage()).toEqual({ url: "https://watch-wave.example/share.png", width: 1200, height: 630 });
  });

  it("names a PNG in public/ that really has that size and stays under 150 KB", () => {
    const file = readFileSync(join(process.cwd(), "public", SHARE_IMAGE_PATH));
    // A PNG is an 8-byte signature, then the IHDR chunk, whose data starts with the width and the height.
    expect(file.subarray(0, 8).toString("latin1")).toBe("\x89PNG\r\n\x1a\n");
    expect({ width: file.readUInt32BE(16), height: file.readUInt32BE(20) }).toEqual(SHARE_IMAGE_SIZE);
    expect(file.length).toBeLessThan(150 * 1024);
  });
});
