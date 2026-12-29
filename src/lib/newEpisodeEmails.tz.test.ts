// The job decides by UTC dates; this file runs it in a zone west of UTC to prove the machine's own zone
// never leaks in. Set before any Date is used (the imports below create none).
const zoneBefore = process.env.TZ;
process.env.TZ = "America/New_York";

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  db: {
    userPreferences: { findMany: vi.fn(), updateMany: vi.fn() },
    episodeNotice: { findMany: vi.fn(), createMany: vi.fn() },
  },
  sendEmail: vi.fn(),
  followedShowIds: vi.fn(),
  watchedAmong: vi.fn(),
  getDetailsSettled: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: m.db }));
vi.mock("@/lib/email", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/queries/followedShows", () => ({ followedShowIds: m.followedShowIds, watchedAmong: m.watchedAmong }));
vi.mock("@/lib/tmdb/details", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tmdb/details")>()),
  getDetailsSettled: m.getDetailsSettled,
}));

import { newlyAired, sendNewEpisodeEmails } from "./newEpisodeEmails";
import { todayIso } from "./utils";

const airing = (episodeNumber: number, airDate: string) => ({ seasonNumber: 1, episodeNumber, airDate, name: "Name", stillPath: null });
const show = (id: number, title: string, airDate: string) => ({ id, title, posterPath: null, lastEpisode: airing(id, airDate), nextEpisode: null });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXTAUTH_SECRET", "test-secret");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example");
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => {
  if (zoneBefore === undefined) delete process.env.TZ;
  else process.env.TZ = zoneBefore;
});

describe("the new-episode email's dates in New York", () => {
  // 23:30 on Friday Dec 4 in New York is already Saturday Dec 5 in UTC.
  const evening = new Date("2026-12-04T23:30:00-05:00");

  it("really runs in New York (otherwise the checks below prove nothing)", () => {
    expect(evening.getDate()).toBe(4);
    expect(evening.getUTCDate()).toBe(5);
  });

  it("takes yesterday from the UTC date: Dec 4 has aired, Dec 5 is today and may not be out", () => {
    const today = todayIso(evening);
    expect(today).toBe("2026-12-05");
    const aired = newlyAired([show(1, "Fourth", "2026-12-04"), show(2, "Fifth", "2026-12-05"), show(3, "Second", "2026-12-02"), show(4, "First", "2026-12-01")], today);
    // By the local date (Dec 4) the Dec 4 episode would count as today's and be left out, and Dec 1 would still be in reach.
    expect(aired.map((e) => e.airDate)).toEqual(["2026-12-04", "2026-12-02"]);
  });

  it("runs on those dates: the UTC day decides who is due and what is sent", async () => {
    m.db.userPreferences.findMany.mockResolvedValue([{ userId: "cku1p2x3y0000abcd1234efgh", language: null, user: { email: "ada@example.com" } }]);
    m.db.userPreferences.updateMany.mockResolvedValue({ count: 1 });
    m.db.episodeNotice.findMany.mockResolvedValue([]);
    m.followedShowIds.mockResolvedValue([1, 2]);
    m.watchedAmong.mockResolvedValue([]);
    m.sendEmail.mockResolvedValue(true);
    m.getDetailsSettled.mockResolvedValue(
      [show(1, "Fourth", "2026-12-04"), show(2, "Fifth", "2026-12-05")].map((media) => ({ row: { mediaType: "tv", tmdbId: media.id }, media: { mediaType: "tv", ...media } })),
    );
    await sendNewEpisodeEmails(evening);
    // "Not checked today" starts at UTC midnight, not at New York's (05:00 UTC).
    const { where } = m.db.userPreferences.findMany.mock.calls[0][0];
    expect(where.OR[1].episodesCheckedAt.lt.toISOString()).toBe("2026-12-05T00:00:00.000Z");
    const text = m.sendEmail.mock.calls[0][0].text as string;
    expect(text).toContain("Fourth — S1 E1");
    expect(text).not.toContain("Fifth");
  });
});
