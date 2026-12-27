import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EpisodeJsonLd, SeasonJsonLd } from "@/features/common/JsonLd";
import { siteUrl } from "@/lib/metadata";
import { mapEpisodeDetails, mapSeasonDetails } from "@/lib/tmdb/seasons";
import { mapTvShowDetails } from "@/lib/tmdb/series";
import rawShow from "@/lib/tmdb/__fixtures__/tv-details-1399.json";
import rawEpisode from "@/lib/tmdb/__fixtures__/tv-episode-1399-1-1.json";
import rawSeason from "@/lib/tmdb/__fixtures__/tv-season-1399-1.json";

const show = mapTvShowDetails(rawShow as never);
const season = mapSeasonDetails(rawSeason as never);
const episode = mapEpisodeDetails(rawEpisode as never);

/** The JSON-LD documents an element renders, parsed. */
function documents(element: React.ReactElement) {
  const scripts = renderToStaticMarkup(element).match(/<script type="application\/ld\+json">.*?<\/script>/g) ?? [];
  return scripts.map((script) => JSON.parse(script.replace(/^<script[^>]*>|<\/script>$/g, "")));
}

const crumbs = (doc: { itemListElement: { name: string; item: string }[] }) =>
  doc.itemListElement.map(({ name, item }) => [name, item.slice(siteUrl().length)]);

describe("SeasonJsonLd", () => {
  it("renders the season and the trail the page shows: series, then season", async () => {
    const [seasonDoc, trail, ...rest] = documents(await SeasonJsonLd({ show, season }));
    expect(rest).toEqual([]);
    expect(seasonDoc).toMatchObject({ "@type": "TVSeason", url: `${siteUrl()}/series/1399/season/1` });
    expect(trail["@type"]).toBe("BreadcrumbList");
    expect(crumbs(trail)).toEqual([
      [show.title, "/series/1399"],
      ["Season 1", "/series/1399/season/1"],
    ]);
  });
});

describe("EpisodeJsonLd", () => {
  it("renders the episode and the trail series, season, episode", async () => {
    const [episodeDoc, trail, ...rest] = documents(await EpisodeJsonLd({ show, season, episode }));
    expect(rest).toEqual([]);
    expect(episodeDoc).toMatchObject({ "@type": "TVEpisode", url: `${siteUrl()}/series/1399/season/1/episode/1` });
    expect(crumbs(trail)).toEqual([
      [show.title, "/series/1399"],
      ["Season 1", "/series/1399/season/1"],
      ["Winter Is Coming", "/series/1399/season/1/episode/1"],
    ]);
  });
});
