import { Fragment, type ReactNode } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/href";
import { localized } from "@/i18n/server";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import { buildFollowFeed, monthLabel, type FeedItem, type FeedReason, type FollowedPerson } from "@/lib/follows";
import { mapSettled } from "@/lib/tmdb/details";
import { posterUrl } from "@/lib/tmdb/images";
import { getFollowCredits } from "@/lib/tmdb/people";
import { airDateLabel } from "@/lib/upcoming";
import { todayIso } from "@/lib/utils";

const bdi = (chunks: ReactNode) => <bdi>{chunks}</bdi>;

/**
 * "Directed by A · B as C +2 more": the first two reasons, then a count of the rest, as one message.
 * Names, characters and jobs sit in <bdi>: they can be Latin inside an Arabic line, or the reverse.
 */
function Reasons({ reasons }: { reasons: FeedReason[] }) {
  const t = useTranslations("people.feed");
  const one = (reason: FeedReason) => {
    if (reason.kind === "as") return t.rich("reason.as", { name: reason.name, character: reason.character, bdi });
    if (reason.kind === "job") return t.rich("reason.job", { name: reason.name, job: reason.job, bdi });
    return t.rich(`reason.${reason.kind}`, { name: reason.name, bdi });
  };
  return t.rich("reasons", {
    more: Math.max(reasons.length - 2, 0),
    shown: () =>
      reasons.slice(0, 2).map((reason, i) => (
        <Fragment key={i}>
          {i > 0 && " · "}
          {one(reason)}
        </Fragment>
      )),
  });
}

/** One section; consecutive rows in one month sit under one month label. Renders nothing when empty. */
function Section({ title, items }: { title: string; items: FeedItem[] }) {
  const locale = useLocale();
  const t = useTranslations("people.feed");
  if (items.length === 0) return null;
  const months: FeedItem[][] = [];
  for (const item of items) {
    const month = months[months.length - 1];
    if (month?.[0].date.slice(0, 7) === item.date.slice(0, 7)) month.push(item);
    else months.push([item]);
  }

  return (
    <section data-following-section className="flex flex-col gap-4">
      <Heading as="h2">{title}</Heading>
      {months.map((month) => (
        <div key={month[0].date.slice(0, 7)} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-ink/60">{monthLabel(month[0].date, locale)}</h3>
          <ul className="flex flex-col gap-2">
            {month.map((item) => {
              const src = posterUrl(item.posterPath, "w92");
              const movie = item.mediaType === "movie";
              return (
                <li key={`${item.mediaType}:${item.id}`}>
                  <Link prefetch={false}
                    href={movie ? paths.movieDetails(item.id) : paths.seriesDetails(item.id)}
                    className="flex items-center gap-4 rounded-[14px] bg-surface-secondary/40 p-2 pe-4 text-foreground transition hover:bg-surface-secondary"
                  >
                    <div className="relative h-[69px] w-[46px] shrink-0 overflow-hidden rounded-[8px] bg-surface-secondary">
                      {src && <Image fill sizes="46px" alt="" className="object-cover" src={src} />}
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <span dir="auto" className="truncate text-sm font-medium text-ink/90">{item.title}</span>
                      <span className="truncate text-xs text-ink/60 in-[.light]:text-ink/70">
                        {t("row", { type: item.mediaType, date: airDateLabel(item.date, locale) })}
                      </span>
                      <span className="truncate text-xs text-ink/60 in-[.light]:text-ink/70">
                        <Reasons reasons={item.reasons} />
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * Recently released and Coming soon from the given people's TMDB credits (24h cache). A failed person is skipped with one warning; when every lookup failed the feed says so
 * instead of claiming nothing is new, and the people list below it still renders.
 */
async function FollowFeed({ people, watched }: { people: FollowedPerson[]; watched: string[] }) {
  // ponytail: reads each person's whole credit list (about 0.75 KB a credit) from the 24h cache, in an entry
  // of its own in English (not the person page's, see getFollowCredits); if the page gets slow, or before any
  // home row uses it, cache each person's in-window credits only.
  const [t, tCommon, locale] = await Promise.all([getTranslations("people.feed"), getTranslations("common.actions"), getLocale()]);
  // The rules read TMDB's English (see getFollowCredits); only titles and posters follow the page's language.
  const loaded = await mapSettled(
    people,
    (p) => getFollowCredits(p.personId, toLocale(locale)),
    (p) => `following person ${p.personId}`,
  );

  if (people.length > 0 && loaded.length === 0) {
    const retryHref = await localized(paths.following());
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center text-ink/60">
        <p>{t("loadFailed")}</p>
        {/* A full load: a client navigation could be served from the router cache. */}
        <a href={retryHref} className="text-sm text-ink underline-offset-4 hover:underline">
          {tCommon("tryAgain")}
        </a>
      </div>
    );
  }

  // An English page names everyone as TMDB does in English; the stored snapshot may be Arabic (followed from /ar).
  // Either way the other name stays in `creditedName`, so self-appearance matching sees both.
  const english = toLocale(locale) === "en";
  const { recent, soon } = buildFollowFeed(
    loaded.map(({ item, value }) => ({
      person:
        english && value.name.trim()
          ? { ...item, name: value.name, creditedName: item.name }
          : { ...item, creditedName: value.name },
      credits: value.credits,
    })),
    new Set(watched),
    todayIso(),
  );
  if (recent.length + soon.length === 0) {
    return <p className="py-12 text-center text-ink/60">{t("nothing")}</p>;
  }
  return (
    <>
      <Section title={t("recent")} items={recent} />
      <Section title={t("soon")} items={soon} />
    </>
  );
}

export default FollowFeed;
