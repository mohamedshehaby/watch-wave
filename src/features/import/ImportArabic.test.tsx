import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";
import type { FileRow, ImportResult } from "@/lib/libraryImport";

// This file renders the import feature in Arabic: the setup file's English translator is replaced.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  const core = await import("use-intl/core");
  const { messages: all } = await import("@/i18n/messages");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      core.createTranslator({ locale: "ar", messages: all.ar, namespace: namespace as never, timeZone: "UTC" }),
  };
});
vi.mock("@/lib/actions/libraryImport", () => ({ importRows: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import ImportFlow from "./ImportFlow";
import ImportReport, { CSV_HEADER, CSV_REASONS } from "./ImportReport";

const ar = createTranslator({ locale: "ar", messages: messages.ar, namespace: "import.client" });
const counted = (count: number) => ({ count, formatted: count.toLocaleString("en-US") });

describe("import messages", () => {
  it("writes the CSV's reasons exactly as the English page shows them", () => {
    const { keptYours, ...reasons } = messages.en.import.client.report.reasons;
    expect(CSV_REASONS).toEqual(reasons);
    expect(keptYours).toBe(`${CSV_REASONS.kept} ({yours})`);
    const { file, row, title, year, reason } = messages.en.import.client.report.columns;
    expect(CSV_HEADER).toEqual([file, row, title, year, "IMDb ID", reason]);
  });

  it("counts titles in all six Arabic forms, with grouped Latin digits", () => {
    expect([0, 1, 2, 3, 11, 100, 1234].map((n) => ar("files.titles", counted(n)))).toEqual([
      "لا أعمال",
      "عمل واحد",
      "عملان",
      "3 أعمال",
      "11 عملًا",
      "100 عمل",
      "1,234 عملًا",
    ]);
    expect(ar("files.import", counted(7))).toBe("استيراد 7 أعمال");
    expect(ar("progress.count", { total: 10000, done: "1,200", formatted: "10,000" })).toBe("1,200 من 10,000 عمل");
    expect(ar("progress.minutesLeft", counted(2))).toBe("بقيت دقيقتان تقريبًا");
    expect(ar("refusals.damaged", { row: "3" })).toBe("يبدو أن هذا الملف تالف (الصف 3).");
    expect([0, 1, 2, 3, 11, 100].map((n) => ar("files.noIdSkipped", counted(n)))).toEqual([
      "لم يُتخطَّ أي مسلسل",
      "تم تخطي مسلسل واحد بلا معرّف",
      "تم تخطي مسلسلين بلا معرّف",
      "تم تخطي 3 مسلسلات بلا معرّف",
      "تم تخطي 11 مسلسلًا بلا معرّف",
      "تم تخطي 100 مسلسل بلا معرّف",
    ]);
  });
});

const IMDB_HEADER = "Const,Your Rating,Date Rated,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors";
const imdb = (id: string, title: string, type: string) =>
  `${id},8,2019-05-01,${title},${title},https://www.imdb.com/title/${id}/,${type},8.3,170,1995,Crime,700000,1995-12-15,Michael Mann`;

describe("ImportFlow in Arabic", () => {
  it("shows the kind, the counts and a refusal in Arabic, and keeps file names left to right", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ImportFlow />
      </QueryClientProvider>,
    );
    const ratings = [IMDB_HEADER, imdb("tt0113277", "Heat", "Movie"), imdb("tt0749451", "The Target", "TV Episode"), imdb("xx1", "Broken", "Movie")];
    const diary = "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2023-04-05,Heat,1995,https://boxd.it/d,4,,,2023-04-05";
    await userEvent.setup().upload(screen.getByLabelText("اختر ملفات CSV أو JSON"), [
      new File([ratings.join("\n")], "imdb-ratings.csv", { type: "text/csv" }),
      new File([diary], "diary.csv", { type: "text/csv" }),
      new File(['Date,Name,Year,Letterboxd URI\n2021-03-04,"Heat,1995,x'], "watched.csv", { type: "text/csv" }),
    ]);
    const name = await screen.findByText("imdb-ratings.csv");
    expect(name).toHaveAttribute("dir", "ltr");
    const item = within(name.closest("li") as HTMLElement);
    expect(item.getByText("تقييمات IMDb")).toBeInTheDocument();
    expect(item.getByText("عمل واحد · تم تخطي حلقة واحدة · تعذّرت قراءة صف واحد")).toBeInTheDocument();
    expect(screen.getByText(messages.ar.import.client.refusals.letterboxdOther)).toBeInTheDocument();
    expect(screen.getByText("يبدو أن هذا الملف تالف (الصف 2).")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "استيراد عمل واحد" })).toBeEnabled();
  });

  it("names a Trakt file's kind, its skipped series and a damaged JSON file in Arabic", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ImportFlow />
      </QueryClientProvider>,
    );
    const watchlist = [
      { listed_at: "2023-05-06T10:00:00.000Z", type: "movie", movie: { title: "Heat", year: 1995, ids: { trakt: 1, imdb: "tt0113277", tmdb: 949 } } },
      { listed_at: "2023-05-06T10:00:00.000Z", type: "show", show: { title: "Lost Show", year: 1999, ids: { trakt: 2 } } },
    ];
    await userEvent.setup().upload(screen.getByLabelText("اختر ملفات CSV أو JSON"), [
      new File([JSON.stringify(watchlist)], "watchlist-movies.json", { type: "application/json" }),
      new File(["[{"], "broken.json", { type: "application/json" }),
    ]);
    const item = within((await screen.findByText("watchlist-movies.json")).closest("li") as HTMLElement);
    expect(item.getByText("قائمة مشاهدة Trakt")).toBeInTheDocument();
    expect(item.getByText("عمل واحد · تم تخطي مسلسل واحد بلا معرّف")).toBeInTheDocument();
    expect(screen.getByText("يبدو أن هذا الملف تالف.")).toBeInTheDocument();
  });
});

describe("ImportReport in Arabic", () => {
  it("translates the table on screen and keeps the CSV download in English, and says so", async () => {
    const rows: FileRow[] = [
      { row: 2, title: "Heat", year: "1995", imdbId: "tt0113277", send: { row: 2, imdbId: "tt0113277", rating: 8 } },
      { row: 3, title: "The Wire", year: "2002", imdbId: "tt0306414", send: { row: 3, imdbId: "tt0306414", rating: 9 } },
      { row: 4, title: "+1", year: "2013", imdbId: "tt9999999", send: { row: 4, imdbId: "tt9999999", rating: 6 } },
    ];
    const results = new Map<string, ImportResult>([
      ["0:2", { row: 2, status: "added" }],
      ["0:3", { row: 3, status: "kept", yours: 6 }],
      ["0:4", { row: 4, status: "notFound" }],
    ]);
    let saved: Blob | undefined;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      saved = blob;
      return "blob:report";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {});
    render(<ImportReport covered={new Map()} files={[{ name: "imdb-ratings.csv", source: "imdb", rows }]} results={results} />);

    expect(screen.getByRole("heading", { name: "الملخص" })).toBeInTheDocument();
    // The harness reads these attributes: they stay code values, whatever the language.
    const tile = screen.getByText("تم استيرادها", { selector: "dt" }).parentElement as HTMLElement;
    expect(tile).toHaveAttribute("data-import-count", "imported");
    expect(tile).toHaveAttribute("data-value", "1");
    expect(screen.getByRole("link", { name: "تقييماتك" })).toHaveAttribute("href", "/watchlist?tab=rated");

    const table = screen.getByRole("grid", { name: "الأعمال التي لم تُستورد" });
    const cells = within(table).getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("gridcell").at(-1)?.textContent);
    expect(cells).toEqual(["بقي تقييمك كما هو (6)", "غير موجود على TMDB"]);
    expect(within(table).getAllByText("imdb-ratings.csv")[0]).toHaveAttribute("dir", "ltr");
    expect(screen.getByText(messages.ar.import.client.report.csvNote)).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole("button", { name: "تنزيل القائمة كاملة (CSV)" }));
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await saved!.arrayBuffer());
    expect(text).toBe(
      "﻿File,Row,Title,Year,IMDb ID,Reason\r\n" +
        "imdb-ratings.csv,3,The Wire,2002,tt0306414,Kept your rating (6)\r\n" +
        "imdb-ratings.csv,4,'+1,2013,tt9999999,Not on TMDB\r\n",
    );
    click.mockRestore();
  });
});
