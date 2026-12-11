import { afterEach, describe, expect, it, vi } from "vitest";
const gate = vi.hoisted(() => ({ released: true }));
vi.mock("@/i18n/release", () => ({
  get ARABIC_RELEASED() {
    return gate.released;
  },
}));

import { buildMetadata, DEFAULT_DESCRIPTION, languageAlternates, localeRobots, SITE_NAME, siteUrl } from "@/lib/metadata";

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
