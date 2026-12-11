"use client";
import React from "react";
import { Link } from "@/i18n/navigation";
import { Button, Table } from "@heroui/react";
import { paths } from "@/app/paths";
import { downloadBlob } from "@/features/common/downloadBlob";
import { toCsv } from "@/lib/csv";
import type { FileRow, ImportResult, ImportSource, ImportStatus, SkipReason } from "@/lib/libraryImport";
import { todayIso } from "@/lib/utils";

const TABLE_ROWS = 50;

type Category = "imported" | "already" | "kept" | "notFound" | "skipped" | "failed";
const SUMMARY: [Category, string][] = [
  ["imported", "Imported"],
  ["already", "Already in your library"],
  ["kept", "Kept your rating"],
  ["notFound", "Not found"],
  ["skipped", "Skipped"],
  ["failed", "Couldn't check"],
];

export type ReportFile = { name: string; source: ImportSource; rows: FileRow[] };
type Line = { key: string; file: string; row: number; title: string; year: string; imdbId: string; category: Category; reason: string };

function outcome(status: ImportStatus | SkipReason, source: ImportSource, yours?: number): Pick<Line, "category" | "reason"> {
  switch (status) {
    case "added":
      return { category: "imported", reason: "Imported" };
    case "already":
      return { category: "already", reason: "Already in your library" };
    case "kept":
      return { category: "kept", reason: yours ? `Kept your rating (${yours})` : "Kept your rating" };
    case "notFound":
      return { category: "notFound", reason: source === "imdb" ? "Not on TMDB" : "No match on TMDB" };
    case "ambiguous":
      return { category: "notFound", reason: "Several matches on TMDB" };
    case "episode":
      return { category: "skipped", reason: "TV episode" };
    case "notTitle":
      return { category: "skipped", reason: "Not a movie or series" };
    case "unreadable":
      return { category: "skipped", reason: "Row couldn't be read" };
    case "failed":
      return { category: "failed", reason: "Couldn't check: TMDB didn't answer" };
  }
}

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
      const { category, reason } = outcome(status, f.source, by ? undefined : result?.yours);
      lines.push({ key, file: f.name, row: r.row, title: r.title, year: r.year, imdbId: r.imdbId, category, reason });
    }
  });
  return lines;
}

/** Counts per outcome, links to the library, and the rows not imported: a table of the first 50 and a CSV. */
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
  const lines = React.useMemo(() => reportLines(files, results, covered), [files, results, covered]);
  const missed = lines.filter((l) => l.category !== "imported" && l.category !== "already");

  function download() {
    const csv = toCsv([
      ["File", "Row", "Title", "Year", "IMDb ID", "Reason"],
      ...missed.map((l) => [l.file, String(l.row), l.title, l.year, l.imdbId, l.reason]),
    ]);
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `watch-wave-not-imported-${todayIso()}.csv`);
  }

  const link = "text-white underline-offset-4 hover:underline";
  return (
    <section aria-labelledby="import-summary" className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold outline-none" id="import-summary" ref={headingRef} tabIndex={-1}>
        Summary
      </h2>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {SUMMARY.map(([category, label]) => {
          const value = lines.filter((l) => l.category === category).length;
          return (
            <div className="flex flex-col-reverse rounded-[14px] bg-surface p-4" data-import-count={category} data-value={value} key={category}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-2xl font-semibold">{value.toLocaleString("en-US")}</dd>
            </div>
          );
        })}
      </dl>
      <p className="text-sm text-muted">
        See them in your{" "}
        <Link className={link} href={paths.watchlist()}>
          Watchlist
        </Link>
        ,{" "}
        <Link className={link} href={paths.watchlist("watched")}>
          Watched
        </Link>{" "}
        and{" "}
        <Link className={link} href={paths.watchlist("rated")}>
          Rated
        </Link>{" "}
        tabs.
      </p>

      {missed.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold">Not imported</h3>
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Titles not imported" className="min-w-[640px]">
                <Table.Header>
                  <Table.Column>File</Table.Column>
                  <Table.Column>Row</Table.Column>
                  <Table.Column isRowHeader>Title</Table.Column>
                  <Table.Column>Year</Table.Column>
                  <Table.Column>Reason</Table.Column>
                </Table.Header>
                <Table.Body>
                  {missed.slice(0, TABLE_ROWS).map((l) => (
                    <Table.Row id={l.key} key={l.key} textValue={l.title || l.imdbId}>
                      <Table.Cell>{l.file}</Table.Cell>
                      <Table.Cell>{l.row}</Table.Cell>
                      <Table.Cell>{l.title}</Table.Cell>
                      <Table.Cell>{l.year}</Table.Cell>
                      <Table.Cell>{l.reason}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
          {missed.length > TABLE_ROWS && (
            <p className="text-sm text-muted">
              Showing the first {TABLE_ROWS} of {missed.length.toLocaleString("en-US")}.
            </p>
          )}
          <Button className="self-start" onPress={download} variant="secondary">
            Download the full list (CSV)
          </Button>
        </div>
      )}
    </section>
  );
}
