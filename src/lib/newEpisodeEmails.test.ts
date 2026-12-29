import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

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
// The real worker pool (mapSettled), a stubbed TMDB.
vi.mock("@/lib/tmdb/details", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tmdb/details")>()),
  getDetailsSettled: m.getDetailsSettled,
}));

import { verifyUnsubscribe } from "@/lib/unsubscribeLink";
import { CONFIRMED_EMAIL, newlyAired, NOTICE_DAYS, sendNewEpisodeEmails, USERS_PER_RUN } from "./newEpisodeEmails";

// 10:20 UTC on Friday Dec 11: today is 2026-12-11, yesterday 2026-12-10.
const NOW = new Date("2026-12-11T10:20:00Z");
const TODAY = "2026-12-11";
const YESTERDAY = "2026-12-10";
const U1 = "cku1p2x3y0000abcd1234efgh";
const U2 = "cku1p2x3y0001abcd1234efgh";

// What TMDB knows about an episode and the email must never repeat.
const SPOILER_NAME = "The One Where The Hero Dies";
const SPOILER_OVERVIEW = "The hero dies in the last scene.";
const airing = (seasonNumber: number, episodeNumber: number, airDate: string | null) => ({
  seasonNumber, episodeNumber, airDate, name: SPOILER_NAME, overview: SPOILER_OVERVIEW, stillPath: "/still.jpg",
});
type Airing = ReturnType<typeof airing>;
const show = (id: number, title: string, lastEpisode: Airing | null, nextEpisode: Airing | null = null) => ({
  id, title, posterPath: null, overview: SPOILER_OVERVIEW, lastEpisode, nextEpisode,
});
const details = (...shows: ReturnType<typeof show>[]) =>
  shows.map((media) => ({ row: { mediaType: "tv", tmdbId: media.id }, media: { mediaType: "tv", ...media } }));
const account = (userId: string, language: string | null = null, email: string | null = `${userId}@example.com`) => ({
  userId, language, user: { email },
});
const DUE = { OR: [{ episodesCheckedAt: null }, { episodesCheckedAt: { lt: new Date("2026-12-11T00:00:00.000Z") } }] };
const sent = (call = 0) => m.sendEmail.mock.calls[call][0] as { to: string; subject: string; text: string; headers: Record<string, string> };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXTAUTH_SECRET", "test-secret");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://watch.example/");
  m.db.userPreferences.findMany.mockResolvedValue([account(U1)]);
  m.db.userPreferences.updateMany.mockResolvedValue({ count: 1 });
  m.db.episodeNotice.findMany.mockResolvedValue([]);
  m.db.episodeNotice.createMany.mockResolvedValue({ count: 0 });
  m.followedShowIds.mockResolvedValue([1, 2]);
  m.watchedAmong.mockResolvedValue([]);
  m.getDetailsSettled.mockResolvedValue(details(show(1, "Beta Show", airing(1, 5, YESTERDAY)), show(2, "Alpha Show", airing(2, 3, YESTERDAY))));
  m.sendEmail.mockResolvedValue(true);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("newlyAired (which airings are announced)", () => {
  const dated = (airDate: string | null) => newlyAired([show(1, "Show", airing(1, 1, airDate))], TODAY).map((e) => e.airDate);

  it("announces an episode dated yesterday, and never one dated today or later", () => {
    expect(dated(YESTERDAY)).toEqual([YESTERDAY]);
    // Today's episode may not be out yet: TMDB gives a date, not a time.
    expect(dated(TODAY)).toEqual([]);
    expect(dated("2026-12-12")).toEqual([]);
    expect(dated(null)).toEqual([]);
  });

  it("keeps an airing announceable for NOTICE_DAYS, so a failed or missed day is caught up, and no longer", () => {
    expect(NOTICE_DAYS).toBe(3);
    expect(dated("2026-12-09")).toEqual(["2026-12-09"]);
    expect(dated("2026-12-08")).toEqual(["2026-12-08"]);
    expect(dated("2026-12-07")).toEqual([]);
    expect(dated("2026-11-10")).toEqual([]);
  });

  it("reads the date alone: a cached next episode whose date has passed counts, beside the last one", () => {
    // The 24h TMDB cache: yesterday's episode is still listed as the next one, the one before as the last.
    const aired = newlyAired([show(7, "Daily", airing(3, 11, "2026-12-09"), airing(3, 12, YESTERDAY))], TODAY);
    expect(aired.map((e) => [e.episodeNumber, e.airDate])).toEqual([[12, YESTERDAY], [11, "2026-12-09"]]);
    // A next episode that is still to come is not announced.
    expect(newlyAired([show(7, "Weekly", airing(3, 11, "2026-12-01"), airing(3, 12, "2026-12-15"))], TODAY)).toEqual([]);
  });

  it("lists the newest first, then by show title", () => {
    const aired = newlyAired(
      [show(1, "Zeta", airing(1, 1, YESTERDAY)), show(2, "Alpha", airing(1, 1, YESTERDAY)), show(3, "Mid", airing(1, 1, "2026-12-09"))],
      TODAY,
    );
    expect(aired.map((e) => e.showTitle)).toEqual(["Alpha", "Zeta", "Mid"]);
  });
});

describe("sendNewEpisodeEmails: who is looked at", () => {
  it("reads at most USERS_PER_RUN opted-in accounts with a confirmed address that were not checked today, least recently checked first", async () => {
    await sendNewEpisodeEmails(NOW);
    expect(USERS_PER_RUN).toBe(50);
    expect(m.db.userPreferences.findMany).toHaveBeenCalledTimes(1);
    expect(m.db.userPreferences.findMany).toHaveBeenCalledWith({
      where: { emailNewEpisodes: true, ...DUE, user: CONFIRMED_EMAIL },
      orderBy: [{ episodesCheckedAt: { sort: "asc", nulls: "first" } }, { userId: "asc" }],
      take: 50,
      select: { userId: true, language: true, user: { select: { email: true } } },
    });
  });

  it("counts an address as confirmed exactly as the account page does: verified, or an account with no password", () => {
    expect(CONFIRMED_EMAIL).toEqual({ email: { not: null }, OR: [{ emailVerified: { not: null } }, { hashedPassword: null }] });
  });

  it("claims each account with a conditional stamp before any work, and leaves one another run claimed", async () => {
    m.db.userPreferences.findMany.mockResolvedValue([account(U1), account(U2)]);
    m.db.userPreferences.updateMany.mockImplementation(async ({ where }: { where: { userId: string } }) => ({ count: where.userId === U1 ? 0 : 1 }));
    const result = await sendNewEpisodeEmails(NOW);
    expect(m.db.userPreferences.updateMany).toHaveBeenCalledWith({
      where: { userId: U1, emailNewEpisodes: true, ...DUE },
      data: { episodesCheckedAt: NOW },
    });
    // U1 was stamped by a duplicate or overlapping run: nothing is read or sent for it.
    expect(m.followedShowIds.mock.calls.map(([userId]) => userId)).toEqual([U2]);
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    expect(sent().to).toBe(`${U2}@example.com`);
    expect(result).toEqual({ checked: 1, sent: 1, failed: 0 });
  });

  // More at once would multiply getDetailsSettled's pool of 8 TMDB requests in flight per account.
  it("works on one account at a time", async () => {
    m.db.userPreferences.findMany.mockResolvedValue(Array.from({ length: 8 }, (_, i) => account(`cku1p2x3y000${i}abcd1234efgh`)));
    let inFlight = 0;
    let most = 0;
    m.followedShowIds.mockImplementation(async () => {
      most = Math.max(most, ++inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight--;
      return [];
    });
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 8, sent: 0, failed: 0 });
    expect(most).toBe(1);
  });

  it("starts no account once the run is out of time, and does not claim it", async () => {
    m.db.userPreferences.findMany.mockResolvedValue([account(U1), account(U2)]);
    const clock = vi.spyOn(Date, "now");
    clock.mockReturnValueOnce(1_000_000); // the run starts
    clock.mockReturnValue(1_000_000 + 40_001); // every later look at the clock
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 0, sent: 0, failed: 0 });
    expect(m.db.userPreferences.updateMany).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("carries on after one account fails, and logs neither its id nor its address", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    m.db.userPreferences.findMany.mockResolvedValue([account(U1), account(U2)]);
    m.followedShowIds.mockImplementation(async (userId: string) => {
      if (userId === U1) throw Object.assign(new Error(`query failed for ${U1} ${U1}@example.com`), { code: "P1001" });
      return [1, 2];
    });
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 2, sent: 1, failed: 1 });
    expect(sent().to).toBe(`${U2}@example.com`);
    expect(err).toHaveBeenCalledWith("new-episode email failed", { name: "Error", code: "P1001" });
    expect(JSON.stringify(err.mock.calls)).not.toContain(U1);
  });
});

describe("sendNewEpisodeEmails: what one account gets", () => {
  it("sends one email listing every new episode, with the English text pinned", async () => {
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(m.followedShowIds).toHaveBeenCalledWith(U1, 60);
    expect(m.getDetailsSettled).toHaveBeenCalledWith([{ mediaType: "tv", tmdbId: 1 }, { mediaType: "tv", tmdbId: 2 }], "new-episode email");
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    const unsubscribe = sent().headers["List-Unsubscribe"].slice(1, -1);
    expect(sent()).toEqual({
      to: `${U1}@example.com`,
      subject: "2 new episodes of series you follow have aired",
      text: [
        "New episodes of series you follow have aired:",
        "Alpha Show — S2 E3\nhttps://watch.example/series/2/season/2/episode/3",
        "Beta Show — S1 E5\nhttps://watch.example/series/1/season/1/episode/5",
        `You get this email because you turned on “Email me when a new episode airs” in your Watch Wave preferences. To stop these emails, open this link:\n\n${unsubscribe}`,
      ].join("\n\n"),
      headers: { "List-Unsubscribe": `<${unsubscribe}>` },
    });
  });

  it("links to an unsubscribe page that this server's signature opens, for this account only", async () => {
    await sendNewEpisodeEmails(NOW);
    const url = new URL(sent().headers["List-Unsubscribe"].slice(1, -1));
    expect(`${url.origin}${url.pathname}`).toBe("https://watch.example/unsubscribe");
    expect(url.searchParams.get("u")).toBe(U1);
    expect(verifyUnsubscribe(url.searchParams.get("u"), url.searchParams.get("s"))).toBe(true);
    expect(verifyUnsubscribe(U2, url.searchParams.get("s"))).toBe(false);
  });

  it("names the series and the episode's numbers only: never its name, overview or image", async () => {
    await sendNewEpisodeEmails(NOW);
    const everything = JSON.stringify(sent());
    expect(everything).not.toContain(SPOILER_NAME);
    expect(everything).not.toContain(SPOILER_OVERVIEW);
    expect(everything).not.toContain("still.jpg");
    expect(sent().text).toContain("Alpha Show — S2 E3");
  });

  it("words one episode in the singular", async () => {
    m.getDetailsSettled.mockResolvedValue(details(show(1, "Beta Show", airing(1, 5, YESTERDAY))));
    await sendNewEpisodeEmails(NOW);
    expect(sent().subject).toBe("A new episode of a series you follow has aired");
    expect(sent().text.startsWith("A new episode of a series you follow has aired:\n\nBeta Show — S1 E5\n")).toBe(true);
  });

  it("writes the email in the account's saved language, with links to that language's pages", async () => {
    m.db.userPreferences.findMany.mockResolvedValue([account(U1, "ar")]);
    await sendNewEpisodeEmails(NOW);
    const unsubscribe = sent().headers["List-Unsubscribe"].slice(1, -1);
    expect(unsubscribe.startsWith(`https://watch.example/ar/unsubscribe?u=${U1}&s=`)).toBe(true);
    expect(sent().subject).toBe("عُرضت حلقتان جديدتان من مسلسلات تتابعها");
    expect(sent().text).toBe(
      [
        "عُرضت حلقتان جديدتان من مسلسلات تتابعها:",
        // The show's name is isolated: it is TMDB's English title inside an Arabic line.
        "\u2068Alpha Show\u2069 — الموسم 2، الحلقة 3\nhttps://watch.example/ar/series/2/season/2/episode/3",
        "\u2068Beta Show\u2069 — الموسم 1، الحلقة 5\nhttps://watch.example/ar/series/1/season/1/episode/5",
        `تصلك هذه الرسالة لأنك فعّلت خيار «أرسل لي بريدًا عند عرض حلقة جديدة» في تفضيلاتك على Watch Wave. لإيقاف هذه الرسائل، افتح هذا الرابط:\n\n${unsubscribe}`,
      ].join("\n\n"),
    );
  });

  it.each([[null], ["en"], ["fr"], [""]])("writes English when the saved language is %j", async (language) => {
    m.db.userPreferences.findMany.mockResolvedValue([account(U1, language)]);
    await sendNewEpisodeEmails(NOW);
    expect(sent().subject).toBe("2 new episodes of series you follow have aired");
    expect(sent().headers["List-Unsubscribe"]).toContain("https://watch.example/unsubscribe?");
  });

  it("leaves out an episode the user has watched", async () => {
    m.watchedAmong.mockResolvedValue(["2:2:3"]);
    await sendNewEpisodeEmails(NOW);
    // Only the candidates are asked about, never the user's whole history.
    expect(m.watchedAmong).toHaveBeenCalledWith(U1, [
      { showId: 2, seasonNumber: 2, episodeNumber: 3 },
      { showId: 1, seasonNumber: 1, episodeNumber: 5 },
    ]);
    expect(sent().subject).toBe("A new episode of a series you follow has aired");
    expect(sent().text).not.toContain("Alpha Show");
    expect(m.db.episodeNotice.createMany).toHaveBeenCalledWith({
      data: [{ userId: U1, showId: 1, seasonNumber: 1, episodeNumber: 5 }],
      skipDuplicates: true,
    });
  });

  it("sends nothing when the user follows nothing, without asking TMDB", async () => {
    m.followedShowIds.mockResolvedValue([]);
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 1, sent: 0, failed: 0 });
    expect(m.getDetailsSettled).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("counts an account none of whose series could be loaded as failed, not as a day on which nothing aired", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    // getDetailsSettled drops every failed lookup, so a TMDB outage or a revoked key is an empty answer.
    m.getDetailsSettled.mockResolvedValue([]);
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 1, sent: 0, failed: 1 });
    expect(err).toHaveBeenCalledWith("new-episode email failed", { name: "Error", code: "noSeriesLoaded" });
    expect(m.watchedAmong).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(m.db.episodeNotice.createMany).not.toHaveBeenCalled();
  });

  it("still announces what loaded when only some of the series could be", async () => {
    // Two followed, one answered: the other is tried again by tomorrow's run, inside the window.
    m.getDetailsSettled.mockResolvedValue(details(show(2, "Alpha Show", airing(2, 3, YESTERDAY))));
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(sent().text).toContain("Alpha Show — S2 E3");
  });

  it("sends nothing when nothing aired in the window, without reading the watched or announced episodes", async () => {
    m.getDetailsSettled.mockResolvedValue(details(show(1, "Beta Show", airing(1, 5, "2026-12-01"), airing(1, 6, TODAY))));
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 1, sent: 0, failed: 0 });
    expect(m.watchedAmong).not.toHaveBeenCalled();
    expect(m.db.episodeNotice.findMany).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });
});

describe("sendNewEpisodeEmails: an episode is announced once", () => {
  it("leaves out an episode already announced to this user", async () => {
    m.db.episodeNotice.findMany.mockResolvedValue([{ showId: 1, seasonNumber: 1, episodeNumber: 5 }]);
    await sendNewEpisodeEmails(NOW);
    expect(m.db.episodeNotice.findMany).toHaveBeenCalledWith({
      where: { userId: U1, OR: [{ showId: 2, seasonNumber: 2, episodeNumber: 3 }, { showId: 1, seasonNumber: 1, episodeNumber: 5 }] },
      select: { showId: true, seasonNumber: true, episodeNumber: true },
      take: 2,
    });
    expect(sent().text).toContain("Alpha Show — S2 E3");
    expect(sent().text).not.toContain("Beta Show");
    expect(m.db.episodeNotice.createMany).toHaveBeenCalledWith({
      data: [{ userId: U1, showId: 2, seasonNumber: 2, episodeNumber: 3 }],
      skipDuplicates: true,
    });
  });

  it("sends nothing and writes nothing when every new episode was already announced", async () => {
    m.db.episodeNotice.findMany.mockResolvedValue([
      { showId: 1, seasonNumber: 1, episodeNumber: 5 },
      { showId: 2, seasonNumber: 2, episodeNumber: 3 },
    ]);
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 1, sent: 0, failed: 0 });
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(m.db.episodeNotice.createMany).not.toHaveBeenCalled();
  });

  it("records the episodes only after the email was sent", async () => {
    const order: string[] = [];
    m.sendEmail.mockImplementation(async () => {
      order.push("send");
      return true;
    });
    m.db.episodeNotice.createMany.mockImplementation(async () => {
      order.push("record");
      return { count: 2 };
    });
    await sendNewEpisodeEmails(NOW);
    expect(order).toEqual(["send", "record"]);
    expect(m.db.episodeNotice.createMany).toHaveBeenCalledWith({
      data: [
        { userId: U1, showId: 2, seasonNumber: 2, episodeNumber: 3 },
        { userId: U1, showId: 1, seasonNumber: 1, episodeNumber: 5 },
      ],
      skipDuplicates: true,
    });
  });

  it("records nothing when the send fails, so the next day's run sends the same episodes", async () => {
    m.sendEmail.mockResolvedValue(false);
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 1, sent: 0, failed: 1 });
    expect(m.db.episodeNotice.createMany).not.toHaveBeenCalled();

    // The next day the episodes are dated two days ago: still inside the window, still not recorded.
    m.sendEmail.mockResolvedValue(true);
    expect(await sendNewEpisodeEmails(new Date("2026-12-12T10:40:00Z"))).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(sent(1).subject).toBe("2 new episodes of series you follow have aired");
    expect(m.db.episodeNotice.createMany).toHaveBeenCalledTimes(1);
  });

  it("sends nothing, and records nothing, when there is no secret to sign the unsubscribe link with", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NEXTAUTH_SECRET", "");
    expect(await sendNewEpisodeEmails(NOW)).toEqual({ checked: 1, sent: 0, failed: 1 });
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(m.db.episodeNotice.createMany).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledWith("new-episode email failed", { name: "Error", code: undefined });
  });
});

describe("the email's Arabic messages", () => {
  const ar = createTranslator({ locale: "ar", messages: messages.ar, namespace: "account.emails.newEpisodes" });
  const en = createTranslator({ locale: "en", messages: messages.en, namespace: "account.emails.newEpisodes" });

  it("count episodes with every plural form and Latin digits", () => {
    expect([0, 1, 2, 3, 11, 100].map((count) => ar("subject", { count }))).toEqual([
      "لا حلقات جديدة من المسلسلات التي تتابعها",
      "عُرضت حلقة جديدة من مسلسل تتابعه",
      "عُرضت حلقتان جديدتان من مسلسلات تتابعها",
      "عُرضت 3 حلقات جديدة من مسلسلات تتابعها",
      "عُرضت 11 حلقة جديدة من مسلسلات تتابعها",
      "عُرضت 100 حلقة جديدة من مسلسلات تتابعها",
    ]);
    expect([1, 2, 3, 11].map((count) => ar("intro", { count }))).toEqual([
      "عُرضت حلقة جديدة من مسلسل تتابعه:",
      "عُرضت حلقتان جديدتان من مسلسلات تتابعها:",
      "عُرضت حلقات جديدة من مسلسلات تتابعها:",
      "عُرضت حلقات جديدة من مسلسلات تتابعها:",
    ]);
  });

  it("name the switch as the account page labels it, in both languages", () => {
    expect(en("footer", { link: "" })).toContain(`“${messages.en.account.client.preferences.emailNewEpisodes.label}”`);
    expect(ar("footer", { link: "" })).toContain(`«${messages.ar.account.client.preferences.emailNewEpisodes.label}»`);
  });
});
