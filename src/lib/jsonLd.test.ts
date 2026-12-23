import { describe, expect, it } from "vitest";
import { breadcrumbJsonLd, movieJsonLd, personJsonLd, serializeJsonLd, seriesJsonLd } from "@/lib/jsonLd";
import { mapMovieDetails } from "@/lib/tmdb/movies";
import { mapPerson } from "@/lib/tmdb/people";
import { mapTvShowDetails } from "@/lib/tmdb/series";
import rawMovie from "@/lib/tmdb/__fixtures__/movie-details-969681.json";
import rawPerson from "@/lib/tmdb/__fixtures__/person-287.json";
import rawShow from "@/lib/tmdb/__fixtures__/tv-details-1399.json";

const BASE = "https://example.test";
const movie = mapMovieDetails(rawMovie as never);
const show = mapTvShowDetails(rawShow as never);
const person = mapPerson(rawPerson as never);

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
