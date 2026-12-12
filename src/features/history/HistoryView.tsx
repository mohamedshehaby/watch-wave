import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import NamedHistoryDays, { HistoryDays } from "@/features/history/HistoryDays";
import YearSelect from "@/features/stats/YearSelect";
import { getHistoryPage } from "@/lib/actions/history";
import { buildHistoryDays, HISTORY_DAYS, HISTORY_MAX_SHOWS, parseHistoryYear } from "@/lib/history";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { yearOptions } from "@/lib/stats";

const TITLE = "text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl";
const PANEL = "flex flex-col items-center gap-4 rounded-[14px] bg-surface px-6 py-16 text-center";
const BUTTON = "rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90";
/**
 * /history: what the user marked as watched, as a diary of UTC days. The page is database only and paints at
 * once; the names and posters of its episode rows stream in behind one Suspense (the route cannot 404), for
 * at most HISTORY_MAX_SHOWS distinct shows, newest rows first.
 */
async function HistoryView({ year: rawYear, page }: { year?: string | string[]; page: number }) {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const t = await getTranslations("stats");
  const currentYear = new Date().getUTCFullYear();
  const year = parseHistoryYear(rawYear, currentYear);
  const pathYear = year === "all" ? undefined : year;
  const { counts, titles, shows, totalDays, oldest } = await getHistoryPage(page, year);

  if (oldest === null) {
    return (
      <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
        <h1 className={TITLE}>{t("history.title")}</h1>
        <div className={PANEL}>
          <p className="text-ink/80">{t("history.empty")}</p>
          <Link className={BUTTON} href={paths.trending()}>
            {t("browseTrending")}
          </Link>
        </div>
      </Container>
    );
  }

  const pages = Math.ceil(totalDays / HISTORY_DAYS);
  if (counts.length === 0 && totalDays > 0) redirect(await localized(paths.history({ year: pathYear, page: pages })));

  const days = buildHistoryDays(counts, titles, shows);
  const showIds = Array.from(
    new Set(days.flatMap((d) => d.entries.flatMap((e) => (e.kind === "episodes" ? [e.showId] : [])))),
  ).slice(0, HISTORY_MAX_SHOWS);

  // The current year down to the oldest with history; a valid ?year= older than that still gets its option.
  const years = yearOptions(oldest, currentYear);
  if (year !== "all" && !years.includes(year)) years.push(year);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className={TITLE}>{t("history.title")}</h1>
          <p className="text-sm text-muted">{t("basis")}</p>
        </div>
        <YearSelect value={String(year)} years={years} currentYear={currentYear} route="history" />
      </header>

      {totalDays === 0 ? (
        <div className={PANEL}>
          <p className="text-ink/80">{t("nothingInYear", { year: String(year) })}</p>
          <Link className={BUTTON} href={paths.history()}>
            {t("seeAllTime")}
          </Link>
        </div>
      ) : (
        <>
          {showIds.length === 0 ? (
            <HistoryDays days={days} shows={new Map()} />
          ) : (
            <Suspense fallback={<HistoryDays days={days} shows={null} />}>
              <NamedHistoryDays days={days} showIds={showIds} />
            </Suspense>
          )}
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Container>
  );
}

export default HistoryView;
