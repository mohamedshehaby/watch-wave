import { describe, expect, it } from "vitest";
import {
  breadcrumbJsonLd,
  episodeJsonLd,
  movieJsonLd,
  personJsonLd,
  seasonJsonLd,
  serializeJsonLd,
  seriesJsonLd,
} from "@/lib/jsonLd";
import { mapMovieDetails } from "@/lib/tmdb/movies";
import { mapPerson } from "@/lib/tmdb/people";
import { mapEpisodeDetails, mapSeasonDetails } from "@/lib/tmdb/seasons";
import { mapTvShowDetails } from "@/lib/tmdb/series";
import rawMovie from "@/lib/tmdb/__fixtures__/movie-details-969681.json";
import rawPerson from "@/lib/tmdb/__fixtures__/person-287.json";
import rawShow from "@/lib/tmdb/__fixtures__/tv-details-1399.json";
import rawEpisode from "@/lib/tmdb/__fixtures__/tv-episode-1399-1-1.json";
import rawSeason from "@/lib/tmdb/__fixtures__/tv-season-1399-1.json";

const BASE = "https://example.test";
const movie = mapMovieDetails(rawMovie as never);
const show = mapTvShowDetails(rawShow as never);
const person = mapPerson(rawPerson as never);
const season = mapSeasonDetails(rawSeason as never);
const episode = mapEpisodeDetails(rawEpisode as never);

describe("movieJsonLd", () => {
  it("describes the movie from its details, with TMDB's rating and vote count", () => {
    const ld = movieJsonLd(movie, "en", BASE);
    expect(ld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Movie",
      name: movie.title,
      url: `${BASE}/movies/969681`,
      inLanguage: "en",
      datePublished: rawMovie.release_date,
      genre: rawMovie.genres.map((g) => g.name),
      duration: `PT${rawMovie.runtime}M`,
      aggregateRating: { "@type": "AggregateRating", bestRating: 10, ratingCount: rawMovie.vote_count },
    });
    expect(ld.image).toBe(`https://image.tmdb.org/t/p/w500${rawMovie.poster_path}`);
  });

  it("uses the Arabic URL and language on an Arabic page", () => {
    expect(movieJsonLd(movie, "ar", BASE)).toMatchObject({ url: `${BASE}/ar/movies/969681`, inLanguage: "ar" });
  });

  it("leaves out what TMDB does not have instead of emitting null, empty or a rating with no votes", () => {
    const bare = movieJsonLd(
      { ...movie, overview: " ", posterPath: null, releaseDate: "", genres: [], runtime: null, voteCount: 0, rating: 0 },
      "en",
      BASE,
    );
    expect(Object.keys(bare).sort()).toEqual(["@context", "@type", "inLanguage", "name", "url"].sort());
    expect(movieJsonLd({ ...movie, voteCount: undefined }, "en", BASE)).not.toHaveProperty("aggregateRating");
    expect(JSON.stringify(bare)).not.toContain("null");
  });

  it("does not throw when TMDB sends a null overview (the mappers pass it through)", () => {
    expect(movieJsonLd({ ...movie, overview: null as never }, "en", BASE)).not.toHaveProperty("description");
    expect(seriesJsonLd({ ...show, overview: null as never }, "en", BASE)).not.toHaveProperty("description");
  });
});

describe("seriesJsonLd", () => {
  it("describes the series and links its creators to their pages", () => {
    const ld = seriesJsonLd(show, "ar", BASE);
    expect(ld).toMatchObject({
      "@type": "TVSeries",
      name: show.title,
      url: `${BASE}/ar/series/1399`,
      inLanguage: "ar",
      startDate: rawShow.first_air_date,
      numberOfSeasons: rawShow.number_of_seasons,
      aggregateRating: { ratingCount: rawShow.vote_count },
    });
    expect(ld.creator).toEqual(
      show.creators.map((c) => ({ "@type": "Person", name: c.name, url: `${BASE}/ar/people/${c.id}` })),
    );
  });

  it("has no creator key for a show credited to nobody", () => {
    expect(seriesJsonLd({ ...show, creators: [] }, "en", BASE)).not.toHaveProperty("creator");
  });
});

describe("seasonJsonLd", () => {
  it("describes the season from its details and names the series it belongs to", () => {
    const ld = seasonJsonLd(show, season, "en", BASE);
    expect(ld).toEqual({
      "@context": "https://schema.org",
      "@type": "TVSeason",
      name: "Season 1",
      url: `${BASE}/series/1399/season/1`,
      inLanguage: "en",
      description: rawSeason.overview,
      image: `https://image.tmdb.org/t/p/w500${rawSeason.poster_path}`,
      datePublished: rawSeason.air_date,
      seasonNumber: 1,
      numberOfEpisodes: rawSeason.episodes.length,
      partOfSeries: { "@type": "TVSeries", name: show.title, url: `${BASE}/series/1399` },
    });
  });

  it("uses the Arabic URLs and language on an Arabic page", () => {
    expect(seasonJsonLd(show, season, "ar", BASE)).toMatchObject({
      url: `${BASE}/ar/series/1399/season/1`,
      inLanguage: "ar",
      partOfSeries: { url: `${BASE}/ar/series/1399` },
    });
  });

  it("leaves out what TMDB does not have: an announced season has no date, poster, overview or episodes", () => {
    const bare = seasonJsonLd(
      show,
      { ...season, overview: " ", posterPath: null, airDate: null, episodeCount: 0 },
      "en",
      BASE,
    );
    expect(Object.keys(bare).sort()).toEqual(
      ["@context", "@type", "inLanguage", "name", "partOfSeries", "seasonNumber", "url"].sort(),
    );
    expect(JSON.stringify(bare)).not.toContain("null");
    expect(seasonJsonLd(show, { ...season, overview: null as never }, "en", BASE)).not.toHaveProperty("description");
  });

  it("describes season 0 (Specials) like any other season, number included", () => {
    const specials = seasonJsonLd(show, { ...season, name: "Specials", seasonNumber: 0 }, "en", BASE);
    expect(specials).toMatchObject({ name: "Specials", seasonNumber: 0, url: `${BASE}/series/1399/season/0` });
  });
});

describe("episodeJsonLd", () => {
  it("describes the episode and names its season and series, each with its page", () => {
    const ld = episodeJsonLd(show, season, episode, "en", BASE);
    expect(ld).toEqual({
      "@context": "https://schema.org",
      "@type": "TVEpisode",
      name: "Winter Is Coming",
      url: `${BASE}/series/1399/season/1/episode/1`,
      inLanguage: "en",
      description: rawEpisode.overview,
      image: `https://image.tmdb.org/t/p/original${rawEpisode.still_path}`,
      datePublished: rawEpisode.air_date,
      episodeNumber: 1,
      partOfSeason: { "@type": "TVSeason", name: "Season 1", seasonNumber: 1, url: `${BASE}/series/1399/season/1` },
      partOfSeries: { "@type": "TVSeries", name: show.title, url: `${BASE}/series/1399` },
    });
  });

  it("uses the Arabic URLs and language on an Arabic page", () => {
    expect(episodeJsonLd(show, season, episode, "ar", BASE)).toMatchObject({
      url: `${BASE}/ar/series/1399/season/1/episode/1`,
      inLanguage: "ar",
      partOfSeason: { url: `${BASE}/ar/series/1399/season/1` },
      partOfSeries: { url: `${BASE}/ar/series/1399` },
    });
  });

  it("leaves out a blank overview, still and air date, and never claims a rating (there is no vote count)", () => {
    const bare = episodeJsonLd(show, season, { ...episode, overview: "", stillPath: null, airDate: null }, "en", BASE);
    expect(Object.keys(bare).sort()).toEqual(
      ["@context", "@type", "episodeNumber", "inLanguage", "name", "partOfSeason", "partOfSeries", "url"].sort(),
    );
    expect(JSON.stringify(bare)).not.toContain("null");
    expect(episodeJsonLd(show, season, episode, "en", BASE)).not.toHaveProperty("aggregateRating");
  });

  it("keeps season 0 in the URLs and the season's number for a special", () => {
    const ld = episodeJsonLd(show, { ...season, name: "Specials", seasonNumber: 0 }, episode, "en", BASE);
    expect(ld).toMatchObject({
      url: `${BASE}/series/1399/season/0/episode/1`,
      partOfSeason: { name: "Specials", seasonNumber: 0, url: `${BASE}/series/1399/season/0` },
    });
  });
});

describe("personJsonLd", () => {
  it("describes the person, without a job title", () => {
    const ld = personJsonLd(person, "en", BASE);
    expect(ld).toMatchObject({
      "@type": "Person",
      name: "Brad Pitt",
      url: `${BASE}/people/287`,
      birthDate: rawPerson.birthday,
      birthPlace: { "@type": "Place", name: rawPerson.place_of_birth },
    });
    expect(ld.image).toBe(`https://image.tmdb.org/t/p/h632${rawPerson.profile_path}`);
    expect(ld).not.toHaveProperty("deathDate");
    expect(ld).not.toHaveProperty("jobTitle");
  });
});

describe("breadcrumbJsonLd", () => {
  it("numbers the trail and localizes every URL", () => {
    const ld = breadcrumbJsonLd(
      [
        { name: "Watch Wave", path: "/" },
        { name: "People", path: "/people" },
      ],
      "ar",
      BASE,
    );
    expect(ld.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Watch Wave", item: `${BASE}/ar` },
      { "@type": "ListItem", position: 2, name: "People", item: `${BASE}/ar/people` },
    ]);
  });

  it("leaves out a crumb whose name is blank (an episode TMDB has no name for), so no item is nameless", () => {
    const ld = breadcrumbJsonLd(
      [
        { name: "Game of Thrones", path: "/series/1399" },
        { name: "Season 1", path: "/series/1399/season/1" },
        { name: " ", path: "/series/1399/season/1/episode/1" },
      ],
      "ar",
      BASE,
    );
    expect(ld.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Game of Thrones", item: `${BASE}/ar/series/1399` },
      { "@type": "ListItem", position: 2, name: "Season 1", item: `${BASE}/ar/series/1399/season/1` },
    ]);
    expect(breadcrumbJsonLd([{ name: null as never, path: "/" }], "en", BASE).itemListElement).toEqual([]);
  });
});

describe("the season and episode scripts", () => {
  it("escape TMDB text that would close the script element", () => {
    const text = serializeJsonLd(episodeJsonLd(show, { ...season, name: "</script>" }, { ...episode, overview: "<!-- x" }, "en", BASE));
    expect(text).not.toContain("<");
    expect(JSON.parse(text).partOfSeason.name).toBe("</script>");
  });
});

describe("serializeJsonLd", () => {
  it("cannot close the script element or open a comment, and still parses to the same data", () => {
    const data = movieJsonLd({ ...movie, overview: 'A </script><script>alert(1)</script> <!-- twist \u2028' }, "en", BASE);
    const text = serializeJsonLd(data);
    expect(text).not.toContain("<");
    expect(text).not.toContain("\u2028");
    expect(JSON.parse(text)).toEqual(data);
  });
});
