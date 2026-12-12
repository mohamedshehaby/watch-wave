import { afterEach, describe, expect, it, vi } from "vitest";
import seasonFixture from "./__fixtures__/tv-season-1399-1.json";
import episodeFixture from "./__fixtures__/tv-episode-1399-1-1.json";
import { locale } from "next/root-params";
import {
  GUEST_STAR_LIMIT,
  fillSeasonBlanks,
  getEpisodeDetails,
  getSeasonDetails,
  withSeasonText,
  mapEpisode,
  mapEpisodeDetails,
  mapSeasonDetails,
} from "@/lib/tmdb/seasons";
import type {
  RawCastMember,
  RawEpisode,
  RawEpisodeDetails,
  RawSeasonDetails,
} from "@/lib/tmdb/types.raw";

const rawSeason = seasonFixture as unknown as RawSeasonDetails;
const rawEpisode = episodeFixture as unknown as RawEpisodeDetails;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(locale).mockResolvedValue("en");
});

describe("mapEpisode", () => {
  it("maps snake_case fields onto the domain shape", () => {
    // Not episodes[0]: that entry has episode_number === season_number === 1,
    // which would hide a bug that swaps the two fields. episodes[2] has
    // episode_number 3 and season_number 1, so a swap is visible.
    const raw = rawSeason.episodes[2];
    expect(mapEpisode(raw)).toEqual({
      id: raw.id,
      name: raw.name,
      overview: raw.overview,
      episodeNumber: raw.episode_number,
      seasonNumber: raw.season_number,
      airDate: raw.air_date,
      runtime: raw.runtime,
      stillPath: raw.still_path,
      rating: raw.vote_average,
    });
  });

  it("keeps a null runtime, still and air date as null", () => {
    const raw = { ...rawSeason.episodes[0], runtime: null, still_path: null, air_date: null };
    const episode = mapEpisode(raw);
    expect(episode.runtime).toBeNull();
    expect(episode.stillPath).toBeNull();
    expect(episode.airDate).toBeNull();
  });
});

describe("mapSeasonDetails", () => {
  it("maps the season and every episode, ordered by episode number", () => {
    const season = mapSeasonDetails(rawSeason);
    expect(season.seasonNumber).toBe(1);
    expect(season.name).toBe(rawSeason.name);
    expect(season.posterPath).toBe(rawSeason.poster_path);
    expect(season.airDate).toBe(rawSeason.air_date);
    expect(season.episodes).toHaveLength(rawSeason.episodes.length);
    expect(season.episodes.map((e) => e.episodeNumber)).toEqual(
      [...season.episodes.map((e) => e.episodeNumber)].sort((a, b) => a - b),
    );
  });

  it("derives episodeCount from the episodes array, since TMDB omits it here", () => {
    expect(rawSeason).not.toHaveProperty("episode_count");
    expect(mapSeasonDetails(rawSeason).episodeCount).toBe(rawSeason.episodes.length);
  });

  it("sorts scrambled episodes by episode number (synthetic data, independent of the fixture's own ordering)", () => {
    // The recorded fixture's episodes happen to already be ascending, which makes the
    // ordering assertion above tautological (it would pass even if mapSeasonDetails
    // never sorted). Build a raw episodes array whose order is deliberately scrambled
    // so this test can only pass if the mapper actually sorts.
    const scrambledEpisodes: RawEpisode[] = [
      { ...rawSeason.episodes[0], id: 3, episode_number: 3 },
      { ...rawSeason.episodes[0], id: 1, episode_number: 1 },
      { ...rawSeason.episodes[0], id: 2, episode_number: 2 },
    ];
    const raw: RawSeasonDetails = { ...rawSeason, episodes: scrambledEpisodes };

    const season = mapSeasonDetails(raw);

    expect(season.episodes.map((e) => e.episodeNumber)).toEqual([1, 2, 3]);
    expect(season.episodes.map((e) => e.id)).toEqual([1, 2, 3]);
  });
});

describe("mapEpisodeDetails", () => {
  it("maps guest stars through the shared cast mapper and caps them", () => {
    const episode = mapEpisodeDetails(rawEpisode);
    // The fixture is known to carry guest_stars; guest_stars is optional on the raw
    // type only to model TMDB responses that omit it entirely (covered below).
    expect(rawEpisode.guest_stars).toBeDefined();
    const rawGuestStars = rawEpisode.guest_stars ?? [];
    // The fixture carries 21 guest stars, well over GUEST_STAR_LIMIT (12): assert
    // the exact post-cap length, since toBeLessThanOrEqual would also be satisfied
    // by a no-op slice that let all 21 through.
    expect(rawGuestStars.length).toBeGreaterThan(GUEST_STAR_LIMIT);
    expect(episode.guestStars).toHaveLength(GUEST_STAR_LIMIT);

    // guestStars[0] is the LOWEST-order guest star, which need not be guest_stars[0].
    const first = [...rawGuestStars].sort((a, b) => a.order - b.order)[0];
    expect(episode.guestStars[0]).toEqual({
      id: first.id,
      name: first.name,
      character: first.character ?? null,
      profilePath: first.profile_path,
      order: first.order,
    });
  });

  it("sorts guest stars by order and honours an explicit limit", () => {
    const episode = mapEpisodeDetails(rawEpisode, 3);
    expect(episode.guestStars).toHaveLength(3);
    expect(episode.guestStars.map((g) => g.order)).toEqual(
      [...episode.guestStars.map((g) => g.order)].sort((a, b) => a - b),
    );
  });

  it("tolerates a missing guest_stars array", () => {
    // guest_stars is optional on RawEpisodeDetails, so this needs no cast to reach
    // the fallback branch -- omitting it is already a valid RawEpisodeDetails.
    const { guest_stars: _g, ...raw } = rawEpisode;
    expect(mapEpisodeDetails(raw).guestStars).toEqual([]);
  });

  it("sorts out-of-order guest stars by order (synthetic data, independent of the fixture's own ordering)", () => {
    // The recorded fixture's guest_stars happen to already be ascending by order, which makes
    // order-based assertions against it tautological (true whether or not mapEpisodeDetails
    // actually sorts). Build a raw array whose order is deliberately scrambled so this test can
    // only pass if the mapper sorts.
    const outOfOrderGuestStars: RawCastMember[] = [
      { id: 5, name: "Fifth", character: "E", profile_path: null, order: 5 },
      { id: 1, name: "First", character: "A", profile_path: null, order: 1 },
      { id: 3, name: "Third", character: "C", profile_path: null, order: 3 },
    ];
    const raw: RawEpisodeDetails = { ...rawEpisode, guest_stars: outOfOrderGuestStars };

    const episode = mapEpisodeDetails(raw);

    expect(episode.guestStars.map((g) => g.order)).toEqual([1, 3, 5]);
    expect(episode.guestStars.map((g) => g.id)).toEqual([1, 3, 5]);
  });
});

describe("getters", () => {
  it("getSeasonDetails hits /tv/:id/season/:n", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawSeason });
    vi.stubGlobal("fetch", fetchMock);
    const season = await getSeasonDetails(1399, 1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/1399/season/1");
    expect(season.episodes).toHaveLength(rawSeason.episodes.length);
  });

  it("getEpisodeDetails hits /tv/:id/season/:n/episode/:e and accepts string ids", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => rawEpisode });
    vi.stubGlobal("fetch", fetchMock);
    // Distinct season/episode values pin argument order: "1", "1", "1" would pass
    // even if the season and episode arguments were swapped in the URL builder.
    const episode = await getEpisodeDetails("1399", "2", "5");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/tv/1399/season/2/episode/5");
    expect(episode.episodeNumber).toBe(rawEpisode.episode_number);
  });
});

describe("blank Arabic text falls back to English, bounded", () => {
  const ep = (n: number, name: string, overview: string): RawEpisode => ({
    ...rawSeason.episodes[0], id: n, episode_number: n, name, overview,
  });
  const arabic: RawSeasonDetails = {
    ...rawSeason, overview: "", episodes: [ep(1, "الشتاء قادم", "نبذة"), ep(2, "", " "), ep(3, "الحلقة 3", "")],
  };
  const english: RawSeasonDetails = {
    ...rawSeason, overview: "Season one.", episodes: [ep(1, "Winter Is Coming", "One."), ep(2, "The Kingsroad", "Two.")],
  };
  const respond = (...bodies: unknown[]) => {
    const fetchMock = vi.fn();
    for (const body of bodies) fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => body });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const languages = (fetchMock: ReturnType<typeof vi.fn>) =>
    fetchMock.mock.calls.map((call) => new URL(String(call[0])).searchParams.get("language"));

  it("fills only what is blank, matching episodes by number", () => {
    const filled = fillSeasonBlanks(arabic, english);
    expect(filled.overview).toBe("Season one.");
    expect(filled.episodes.map((e) => [e.name, e.overview])).toEqual([
      ["الشتاء قادم", "نبذة"],
      ["The Kingsroad", "Two."],
      ["الحلقة 3", ""], // English has no episode 3: the blank stays
    ]);
  });

  it("makes one English request for the whole season on an Arabic page that asks for it", async () => {
    vi.mocked(locale).mockResolvedValue("ar");
    const fetchMock = respond(arabic, english);
    const season = await getSeasonDetails(1399, 1, true);
    expect(languages(fetchMock)).toEqual(["ar-SA", "en-US"]);
    expect(season.overview).toBe("Season one.");
    expect(season.episodes[1].name).toBe("The Kingsroad");
  });

  it("never makes a second request for cards and stats, for a fully translated season, or on an English page", async () => {
    vi.mocked(locale).mockResolvedValue("ar");
    const defaulted = respond(arabic);
    await getSeasonDetails(1399, 1);
    expect(defaulted).toHaveBeenCalledTimes(1);

    const translated = respond({ ...arabic, overview: "نبذة الموسم", episodes: [ep(1, "الشتاء قادم", "نبذة")] });
    await getSeasonDetails(1399, 1, true);
    expect(translated).toHaveBeenCalledTimes(1);

    vi.mocked(locale).mockResolvedValue("en");
    const englishPage = respond({ ...english, overview: "" });
    await getSeasonDetails(1399, 1, true);
    expect(englishPage).toHaveBeenCalledTimes(1);
  });

  it("keeps the blanks when the English request fails", async () => {
    vi.mocked(locale).mockResolvedValue("ar");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => arabic })
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    const season = await getSeasonDetails(1399, 1, true);
    expect(season.overview).toBe("");
    expect(season.episodes).toHaveLength(3);
  });

  it("gives the episode page its blank text from the season it already fetched", () => {
    const season = mapSeasonDetails(fillSeasonBlanks(arabic, english));
    const blank = mapEpisodeDetails({ ...rawEpisode, episode_number: 2, name: "", overview: "" });
    expect(withSeasonText(blank, season)).toMatchObject({ name: "The Kingsroad", overview: "Two." });
    const own = mapEpisodeDetails({ ...rawEpisode, episode_number: 2, name: "اسم", overview: "نبذة" });
    expect(withSeasonText(own, season)).toMatchObject({ name: "اسم", overview: "نبذة" });
    const unknown = mapEpisodeDetails({ ...rawEpisode, episode_number: 99, name: "", overview: "" });
    expect(withSeasonText(unknown, season)).toBe(unknown);
  });
});
