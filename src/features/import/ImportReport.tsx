"use client";
import React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button, Table } from "@heroui/react";
import { paths } from "@/app/paths";
import { intlLocale } from "@/i18n/format";
import { downloadBlob } from "@/features/common/downloadBlob";
import { toCsv } from "@/lib/csv";
import type { FileRow, ImportResult, ImportSource, ImportStatus, SkipReason } from "@/lib/libraryImport";
import { todayIso } from "@/lib/utils";

const TABLE_ROWS = 50;

type Category = "imported" | "already" | "kept" | "notFound" | "skipped" | "failed";
const SUMMARY: Category[] = ["imported", "already", "kept", "notFound", "skipped", "failed"];

type Reason = "added" | "already" | "kept" | "notOnTmdb" | "noMatch" | "ambiguous" | "episode" | "notTitle" | "noId" | "unreadable" | "failed";

/**
 * The reasons as the CSV download writes them. The file is data (it is opened in a spreadsheet, kept, maybe
 * sent to someone), so it is English in every language, like its header; the page says so. The on-screen
 * table shows the same reasons translated (`import.client.report.reasons`), and a test keeps the two equal.
 */
export const CSV_HEADER = ["File", "Row", "Title", "Year", "IMDb ID", "Reason"];
export const CSV_REASONS: Record<Reason, string> = {
  added: "Imported",
  already: "Already in your library",
  kept: "Kept your rating",
  notOnTmdb: "Not on TMDB",
  noMatch: "No match on TMDB",
  ambiguous: "Several matches on TMDB",
  episode: "TV episode",
  notTitle: "Not a movie or series",
  noId: "Series without an IMDb or TMDB ID",
  unreadable: "Row couldn't be read",
  failed: "Couldn't check: TMDB didn't answer",
};

export type ReportFile = { name: string; source: ImportSource; rows: FileRow[] };
type Line = {
  key: string;
  file: string;
  row: number;
  title: string;
  year: string;
  imdbId: string;
  category: Category;
  reason: Reason;
  /** The rating kept, when the reason is "kept" and the action said which. */
  yours?: number;
};

function outcome(status: ImportStatus | SkipReason, byName: boolean, yours?: number): Pick<Line, "category" | "reason" | "yours"> {
  switch (status) {
    case "added":
      return { category: "imported", reason: "added" };
    case "already":
      return { category: "already", reason: "already" };
    case "kept":
      return { category: "kept", reason: "kept", ...(yours && { yours }) };
    case "notFound":
      return { category: "notFound", reason: byName ? "noMatch" : "notOnTmdb" };
    case "ambiguous":
      return { category: "notFound", reason: "ambiguous" };
    case "episode":
      return { category: "skipped", reason: "episode" };
    case "notTitle":
      return { category: "skipped", reason: "notTitle" };
    case "noId":
      return { category: "skipped", reason: "noId" };
    case "unreadable":
      return { category: "skipped", reason: "unreadable" };
    case "failed":
      return { category: "failed", reason: "failed" };
  }
}

const csvReason = (l: Line) => (l.yours ? `${CSV_REASONS.kept} (${l.yours})` : CSV_REASONS[l.reason]);

/**
 * One line per row with an outcome so far: its skip reason, its result, or for a watched row a ratings file
 * covered (keys "<file index>:<row>"), the outcome of that ratings row. Rows not sent yet have no line.
 */
function reportLines(files: ReportFile[], results: Map<string, ImportResult>, covered: Map<string, string>): Line[] {
  const lines: Line[] = [];
  files.forEach((f, i) => {
    for (const r of f.rows) {
      const key = `${i}:${r.row}`;
      const by = covered.get(key);
      const result = results.get(by ?? key);
      let status: ImportStatus | SkipReason | undefined = r.skip ?? result?.status;
      // The rating marked it watched, so the watched row is already there, whatever happened to the rating.
      if (by && (status === "added" || status === "kept")) status = "already";
      if (!status) continue;
      lines.push({ key, file: f.name, row: r.row, title: r.title, year: r.year, imdbId: r.imdbId, ...outcome(status, !!r.send && "name" in r.send, by ? undefined : result?.yours) });
    }
  });
  return lines;
}

/**
 * Counts per outcome, links to the library, and the rows not imported: a table of the first 50 (translated)
 * and a CSV of all of them (English, see CSV_REASONS).
 */
export default function ImportReport({
  files,
  results,
  covered,
  headingRef,
}: {
  files: ReportFile[];
  results: Map<string, ImportResult>;
  covered: Map<string, string>;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  const t = useTranslations("import.client.report");
  const locale = useLocale();
  const num = (count: number) => count.toLocaleString(intlLocale(locale));
  const lines = React.useMemo(() => reportLines(files, results, covered), [files, results, covered]);
  const missed = lines.filter((l) => l.category !== "imported" && l.category !== "already");

  function download() {
    const csv = toCsv([
      CSV_HEADER,
      ...missed.map((l) => [l.file, String(l.row), l.title, l.year, l.imdbId, csvReason(l)]),
    ]);
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `watch-wave-not-imported-${todayIso()}.csv`);
  }

  const link = "text-ink underline-offset-4 hover:underline";
  return (
    <section aria-labelledby="import-summary" className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold outline-none" id="import-summary" ref={headingRef} tabIndex={-1}>
        {t("heading")}
      </h2>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {SUMMARY.map((category) => {
          const value = lines.filter((l) => l.category === category).length;
          return (
            <div className="flex flex-col-reverse rounded-[14px] bg-surface p-4" data-import-count={category} data-value={value} key={category}>
              <dt className="text-sm text-muted">{t(`categories.${category}`)}</dt>
              <dd className="text-2xl font-semibold">{num(value)}</dd>
            </div>
          );
        })}
      </dl>
      <p className="text-sm text-muted">
        {t.rich("seeThem", {
          watchlist: (chunks) => (
            <Link className={link} href={paths.watchlist()}>
              {chunks}
            </Link>
          ),
          watched: (chunks) => (
            <Link className={link} href={paths.watchlist("watched")}>
              {chunks}
            </Link>
          ),
          rated: (chunks) => (
            <Link className={link} href={paths.watchlist("rated")}>
              {chunks}
            </Link>
          ),
        })}
      </p>

      {missed.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold">{t("notImported")}</h3>
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label={t("tableLabel")} className="min-w-[640px]">
                <Table.Header>
                  <Table.Column>{t("columns.file")}</Table.Column>
                  <Table.Column>{t("columns.row")}</Table.Column>
                  <Table.Column isRowHeader>{t("columns.title")}</Table.Column>
                  <Table.Column>{t("columns.year")}</Table.Column>
                  <Table.Column>{t("columns.reason")}</Table.Column>
                </Table.Header>
                <Table.Body>
                  {missed.slice(0, TABLE_ROWS).map((l) => (
                    <Table.Row id={l.key} key={l.key} textValue={l.title || l.imdbId}>
                      <Table.Cell>
                        <span dir="ltr">{l.file}</span>
                      </Table.Cell>
                      <Table.Cell>{l.row}</Table.Cell>
                      <Table.Cell>
                        {/* A title from the file: usually Latin, whatever the page's language. */}
                        <bdi>{l.title}</bdi>
                      </Table.Cell>
                      <Table.Cell>{l.year}</Table.Cell>
                      <Table.Cell>{l.yours ? t("reasons.keptYours", { yours: String(l.yours) }) : t(`reasons.${l.reason}`)}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
          {missed.length > TABLE_ROWS && (
            <p className="text-sm text-muted">
              {t("showing", { shown: String(TABLE_ROWS), total: num(missed.length) })}
            </p>
          )}
          <Button className="self-start" onPress={download} variant="secondary">
            {t("download")}
          </Button>
          <p className="text-sm text-muted">{t("csvNote")}</p>
        </div>
      )}
    </section>
  );
}
