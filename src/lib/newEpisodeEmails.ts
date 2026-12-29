import type { Prisma } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { paths } from "@/app/paths";
import { localizeHref, toLocale } from "@/i18n/href";
import type { Locale } from "@/i18n/routing";
import { logFailure } from "@/lib/authEmails";
import db from "@/lib/db";
import { sendEmail, type EmailMessage } from "@/lib/email";
import { siteUrl } from "@/lib/metadata";
import { followedShowIds, watchedAmong } from "@/lib/queries/followedShows";
import { getDetailsSettled, mapSettled } from "@/lib/tmdb/details";
import { groupUpcoming, MAX_SHOWS, shift, watchedKey, type FollowedShow, type UpcomingEpisode } from "@/lib/upcoming";
import { unsubscribeSignature } from "@/lib/unsubscribeLink";
import { todayIso } from "@/lib/utils";

// The daily new-episode email, run by GET /api/cron/new-episodes. Server only, and deliberately not a
// "use server" file: nothing here may be callable from the browser.

/**
 * How many days back an airing is still announced. Yesterday is the normal case. The days before it are
 * the second chance that "retried next day" needs: after a failed send, a run Vercel skipped, a user this
 * run did not reach, or a TMDB answer a day old, the episode is no longer dated yesterday.
 */
export const NOTICE_DAYS = 3;

// ponytail: one run looks at USERS_PER_RUN accounts, least recently checked first, and an airing stays
// announceable for NOTICE_DAYS. So while at most 50 accounts have the email on, everyone is checked every
// day; up to USERS_PER_RUN x NOTICE_DAYS (150) everyone is still checked inside the window; past that an
// episode can age out unannounced. The same number caps a run's emails (Resend's free plan allows 100 a
// day, shared with the sign-in emails). The upgrade is a queue: this route enqueues one message per
// account and a consumer does the per-account work, with retries.
export const USERS_PER_RUN = 50;
/**
 * Accounts worked on at once. One, because each looks up to MAX_SHOWS series through getDetailsSettled's own
 * pool of 8, outside the import's lookup slots: N accounts at once are N x 8 TMDB requests in flight, and
 * tmdbFetch neither retries nor backs off a 429 (a show that fails to load is dropped, and its episode is
 * announced a day late, since the account was already claimed for today).
 */
// ponytail: one at a time also puts each account's database reads and its email send in series, so on a
// day with a cold TMDB cache a run may not reach all USERS_PER_RUN accounts inside RUN_BUDGET_MS. Those
// are not claimed, come first in the next run and are still inside NOTICE_DAYS. If runs keep ending with
// accounts unreached, raise this and give getDetailsSettled a smaller pool here, so the product stays 8.
const USER_POOL = 1;
/**
 * No account is started after this long. The function is cut off at 60 s (the route's maxDuration), and
 * neither TMDB nor the email API has a timeout of its own here: an account cut off mid-way was already
 * claimed, so it is tried again by the next day's run, inside the window.
 */
const RUN_BUDGET_MS = 40_000;

/**
 * `emailConfirmed` (src/lib/preferences.ts) as a database filter: an address, and either verified or an
 * account without a password, whose provider vouches for it. Keep the two equal. This filter, not the
 * switch, is what keeps an unconfirmed address from ever being emailed.
 */
export const CONFIRMED_EMAIL = {
  email: { not: null },
  OR: [{ emailVerified: { not: null } }, { hashedPassword: null }],
} satisfies Prisma.UserWhereInput;

/**
 * The airings to announce on `today` (a UTC date): dated before today, at most NOTICE_DAYS back, newest
 * first. Never today's: TMDB gives a date but no time, so an episode dated today may not be out yet. Each
 * show offers its last and its next airing and the date alone decides (groupUpcoming's rule), because the
 * job reads TMDB through the 24h cache, where yesterday's episode is often still listed as the next one.
 */
export function newlyAired(shows: FollowedShow[], today: string): UpcomingEpisode[] {
  // ponytail: a cached "next" airing is a forecast, and the cache entry it comes from can be a day or two
  // old. When TMDB moves that episode's date after the entry was fetched (a postponement, a corrected
  // date), it is announced on its old date although it has not aired, and its EpisodeNotice row then keeps
  // the real airing from being announced. The upgrade: before sending, read the shows whose candidate came
  // from `nextEpisode` once more without the cache, and drop what the fresh answer no longer dates here.
  const since = shift(today, -NOTICE_DAYS);
  return groupUpcoming(shows, new Set(), today).recent.filter((episode) => episode.airDate >= since);
}

type Recipient = { userId: string; email: string; locale: Locale };
type Outcome = "sent" | "nothing" | "failed" | "skipped";

/**
 * Subject and plain text in the user's language. An episode is its show and "S2 E3" only, never its name
 * or overview (spoilers). Show names are TMDB's English ones in both languages: a route handler has no
 * page locale, and one TMDB language keeps one cache entry per show.
 */
async function message(user: Recipient, episodes: UpcomingEpisode[]): Promise<EmailMessage> {
  const signature = unsubscribeSignature(user.userId);
  if (!signature) throw new Error("no secret to sign the unsubscribe link with");
  const t = await getTranslations({ locale: user.locale, namespace: "account.emails.newEpisodes" });
  // The configured origin, never a request's Host header, and the pages in the user's language.
  const link = (path: string) => `${siteUrl()}${localizeHref(path, user.locale)}`;
  const unsubscribe = link(paths.unsubscribe(user.userId, signature));
  const count = episodes.length;
  const lines = episodes.map((e) =>
    t("episode", {
      show: e.showTitle,
      season: String(e.seasonNumber),
      episode: String(e.episodeNumber),
      link: link(paths.episode(e.showId, e.seasonNumber, e.episodeNumber)),
    }),
  );
  return {
    to: user.email,
    subject: t("subject", { count }),
    text: [t("intro", { count }), ...lines, t("footer", { link: unsubscribe })].join("\n\n"),
    // Lets a mail app offer its own "Unsubscribe", which opens the same page. No List-Unsubscribe-Post:
    // nothing here accepts a one-click POST, and the page asks before it changes anything.
    headers: { "List-Unsubscribe": `<${unsubscribe}>` },
  };
}

/** One user: the followed shows' new airings they have not watched and were not told about, in one email. */
async function notify(user: Recipient, today: string): Promise<Outcome> {
  const ids = await followedShowIds(user.userId, MAX_SHOWS);
  if (ids.length === 0) return "nothing";
  const details = await getDetailsSettled(ids.map((tmdbId) => ({ mediaType: "tv" as const, tmdbId })), "new-episode email");
  // getDetailsSettled drops a lookup that failed, so with TMDB down or its key revoked nothing comes back.
  // That is a failure, as on /upcoming, not a day on which nothing aired: the run counts it and says so.
  if (details.length === 0) throw Object.assign(new Error("no followed series could be loaded"), { code: "noSeriesLoaded" });
  const key = ({ showId, seasonNumber, episodeNumber }: UpcomingEpisode) => ({ showId, seasonNumber, episodeNumber });
  const id = (e: UpcomingEpisode) => watchedKey(e.showId, e.seasonNumber, e.episodeNumber);
  // Whole numbers only: Prisma reads an `undefined` field as "no filter" (see watchedAmong).
  const aired = newlyAired(details.flatMap(({ media }) => (media.mediaType === "tv" ? [media] : [])), today).filter((e) =>
    Object.values(key(e)).every(Number.isInteger),
  );
  if (aired.length === 0) return "nothing";

  // Both reads are bounded by the candidates (at most two per followed show), whatever the account holds.
  const [watched, noticed] = await Promise.all([
    watchedAmong(user.userId, aired.map(key)),
    db.episodeNotice.findMany({
      where: { userId: user.userId, OR: aired.map(key) },
      select: { showId: true, seasonNumber: true, episodeNumber: true },
      take: aired.length,
    }),
  ]);
  const known = new Set([...watched, ...noticed.map((n) => watchedKey(n.showId, n.seasonNumber, n.episodeNumber))]);
  const episodes = aired.filter((e) => !known.has(id(e)));
  if (episodes.length === 0) return "nothing";

  if (!(await sendEmail(await message(user, episodes)))) return "failed";
  // ponytail: the rows are written only after the send, so a failed send is tried again by the next run.
  // If the function dies between the two, or this insert fails, the same episodes are emailed once more
  // the next day. An outbox row written before the send (or Resend's Idempotency-Key) would close that.
  // Rows are never deleted either: one per user and announced episode, and only those inside
  // NOTICE_DAYS are ever read, so older ones can be pruned when the table's size matters.
  await db.episodeNotice.createMany({ data: episodes.map((e) => ({ userId: user.userId, ...key(e) })), skipDuplicates: true });
  return "sent";
}

/**
 * One run of the job: up to USERS_PER_RUN accounts that have the email on and a confirmed address, least
 * recently checked first, USER_POOL at a time. Each account is first claimed by stamping `episodesCheckedAt`,
 * a conditional update only one run can win, so it is looked at once a UTC day at most even when Vercel
 * delivers the same run twice or two runs overlap (it documents both). One account's failure is logged by
 * name and code and does not stop the others. Answers counts only, never an id or an address.
 */
export async function sendNewEpisodeEmails(now: Date = new Date()): Promise<{ checked: number; sent: number; failed: number }> {
  const today = todayIso(now);
  const due = { OR: [{ episodesCheckedAt: null }, { episodesCheckedAt: { lt: new Date(`${today}T00:00:00.000Z`) } }] };
  const deadline = Date.now() + RUN_BUDGET_MS;

  const users = await db.userPreferences.findMany({
    where: { emailNewEpisodes: true, ...due, user: CONFIRMED_EMAIL },
    orderBy: [{ episodesCheckedAt: { sort: "asc", nulls: "first" } }, { userId: "asc" }],
    take: USERS_PER_RUN,
    select: { userId: true, language: true, user: { select: { email: true } } },
  });

  const visit = async ({ userId, language, user }: (typeof users)[number]): Promise<Outcome> => {
    // Out of time: not claimed, so the next run starts with this account.
    if (Date.now() > deadline || !user.email) return "skipped";
    try {
      const claimed = await db.userPreferences.updateMany({
        where: { userId, emailNewEpisodes: true, ...due },
        data: { episodesCheckedAt: now },
      });
      if (claimed.count === 0) return "skipped";
      return await notify({ userId, email: user.email, locale: toLocale(language) }, today);
    } catch (err) {
      logFailure("new-episode email", err);
      return "failed";
    }
  };

  const outcomes = (await mapSettled(users, visit, () => "new-episode email", USER_POOL)).map(({ value }) => value);
  const count = (outcome: Outcome) => outcomes.filter((o) => o === outcome).length;
  return { checked: outcomes.length - count("skipped"), sent: count("sent"), failed: count("failed") };
}
