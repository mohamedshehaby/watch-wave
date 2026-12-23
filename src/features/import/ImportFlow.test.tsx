import React, { type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ImportResult, ImportRow, ImportStatus, ImportTarget } from "@/lib/libraryImport";

const { mockImportRows, mockRefresh } = vi.hoisted(() => ({ mockImportRows: vi.fn(), mockRefresh: vi.fn() }));
vi.mock("@/lib/actions/libraryImport", () => ({ importRows: mockImportRows }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

// HeroUI's Select needs a popover (matchMedia/ResizeObserver, absent in jsdom): a native <select> stands in.
// Everything else stays real; the real Select is driven by scripts/visual/signed-in/import-export.mjs.
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  type Choice = { value?: string | null; onChange?: (key: string | null) => void; isDisabled?: boolean };
  const Ctx = React.createContext<Choice>({});
  const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
  const Select = Object.assign(
    ({ children, ...choice }: Choice & { children?: ReactNode }) => <Ctx.Provider value={choice}>{children}</Ctx.Provider>,
    { Trigger: () => null, Value: () => null, Indicator: () => null, Popover: Pass },
  );
  function NativeListBox({ children }: { children?: ReactNode }) {
    const { value, onChange, isDisabled } = React.useContext(Ctx);
    return (
      <select aria-label="Import as" disabled={isDisabled} onChange={(e) => onChange?.(e.target.value || null)} value={value ?? ""}>
        <option value="">Choose</option>
        {children}
      </select>
    );
  }
  const ListBox = Object.assign(NativeListBox, {
    Item: ({ id, textValue }: { id: string; textValue: string }) => <option value={id}>{textValue}</option>,
    ItemIndicator: () => null,
  });
  return { ...actual, Select, ListBox };
});

import ImportFlow, { RETRY_DELAY_MS } from "./ImportFlow";

// ---- fixtures ----
const IMDB_HEADER = "Const,Your Rating,Date Rated,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors";
const imdb = (id: string, rating: number, title: string, type: string, year = "1995") =>
  `${id},${rating},2019-05-01,${title},${title},https://www.imdb.com/title/${id}/,${type},8.3,170,${year},Crime,700000,1995-12-15,Michael Mann`;
const imdbRatings = [
  IMDB_HEADER,
  imdb("tt0113277", 8, "Heat", "Movie"),
  imdb("tt0306414", 9, "The Wire", "TV Series", "2002"),
  imdb("tt0749451", 7, "The Target", "TV Episode", "2002"),
  imdb("tt9999999", 6, "+1", "Movie", "2013"),
  imdb("xx123", 5, "Broken", "Movie"),
].join("\n");
const LB_LIST = "Date,Name,Year,Letterboxd URI";
const lbWatchlist = [LB_LIST, "2024-01-02,Spirited Away,2001,https://boxd.it/a", "2024-01-03,Parasite,2019,https://boxd.it/b"].join("\n");
const lbRatings = ["Date,Name,Year,Letterboxd URI,Rating", '2023-04-05,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/c,4.5'].join("\n");
const lbWatched = [LB_LIST, '2023-04-05,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/c', "2023-04-06,Heat,1995,https://boxd.it/d"].join("\n");
const diary = ["Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date", "2023-04-05,Heat,1995,https://boxd.it/d,4,,,2023-04-05"].join("\n");
const csv = (name: string, text: string) => new File([text], name, { type: "text/csv" });
const manyRatings = (count: number) =>
  [IMDB_HEADER, ...Array.from({ length: count }, (_, i) => imdb(`tt${String(1000000 + i)}`, 7, `Film ${i}`, "Movie"))].join("\n");

// ---- helpers ----
type Call = { target: ImportTarget; rows: ImportRow[] };
const all = (status: ImportStatus, extra: Partial<ImportResult> = {}) => ({ rows }: Call) => ({
  results: rows.map((r) => ({ row: r.row, status, ...extra })),
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let client: QueryClient;
function setup() {
  client = new QueryClient();
  vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <ImportFlow />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const choose = (user: ReturnType<typeof userEvent.setup>, ...files: File[]) =>
  user.upload(screen.getByLabelText("Choose CSV or JSON files"), files);
const fileItem = (name: string) => screen.getByText(name).closest("li") as HTMLElement;
const importButton = () => screen.getByRole("button", { name: /^Import \d/ });
const status = () => screen.getByRole("status");
const count = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;

beforeEach(() => {
  mockImportRows.mockImplementation(async (call: Call) => all("added")(call));
});
afterEach(() => vi.useRealTimers());

describe("ImportFlow: choosing files", () => {
  it("shows each file's kind, counts and Import as default; a refused file shows why and doesn't count", async () => {
    const user = setup();
    await choose(user, csv("imdb-ratings.csv", imdbRatings), csv("watchlist.csv", lbWatchlist), csv("diary.csv", diary));
    expect(within(fileItem("imdb-ratings.csv")).getByText("IMDb ratings")).toBeInTheDocument();
    expect(within(fileItem("imdb-ratings.csv")).getByText("3 titles · 1 TV episode skipped · 1 row couldn't be read")).toBeInTheDocument();
    expect(within(fileItem("imdb-ratings.csv")).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(fileItem("watchlist.csv")).getByText("Letterboxd watchlist")).toBeInTheDocument();
    expect(within(fileItem("watchlist.csv")).getByText("2 titles")).toBeInTheDocument();
    expect(within(fileItem("watchlist.csv")).getByRole("combobox", { name: "Import as" })).toHaveValue("watchlist");
    expect(within(fileItem("diary.csv")).getByText("Use ratings.csv, watched.csv and watchlist.csv instead.")).toBeInTheDocument();
    expect(importButton()).toHaveTextContent("Import 5 titles");
    expect(importButton()).toBeEnabled();
    expect(mockImportRows).not.toHaveBeenCalled();
  });

  it("reads Trakt JSON files: kind from the entries, series without ids counted, damaged JSON refused, rows sent by id", async () => {
    const user = setup();
    const ids = (imdb?: string, tmdb?: number) => ({ trakt: 1, slug: "x", ...(imdb && { imdb }), ...(tmdb && { tmdb }) });
    const ratings = [
      { rated_at: "2019-05-01T10:00:00.000Z", rating: 8, type: "movie", movie: { title: "Heat", year: 1995, ids: ids("tt0113277", 949) } },
      { rated_at: "2019-05-01T10:00:00.000Z", rating: 9, type: "episode", episode: { season: 1, number: 1 }, show: { title: "The Wire", year: 2002, ids: ids("tt0306414") } },
    ];
    const watched = [
      { plays: 3, last_watched_at: "2020-02-03T10:00:00.000Z", show: { title: "The Wire", year: 2002, ids: ids(undefined, 1438) }, seasons: [] },
      { plays: 1, last_watched_at: "2020-02-03T10:00:00.000Z", show: { title: "Lost Show", year: 1999, ids: ids() } },
    ];
    await choose(
      user,
      new File([JSON.stringify(ratings)], "a.json", { type: "application/json" }),
      new File([JSON.stringify(watched)], "b.json", { type: "application/json" }),
      new File(['[{"movie": '], "c.json", { type: "application/json" }),
    );
    expect(within(fileItem("a.json")).getByText("Trakt ratings")).toBeInTheDocument();
    expect(within(fileItem("a.json")).getByText("1 title · 1 TV episode skipped")).toBeInTheDocument();
    expect(within(fileItem("a.json")).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(fileItem("b.json")).getByText("Trakt watched")).toBeInTheDocument();
    expect(within(fileItem("b.json")).getByText("1 title · 1 series without an ID skipped")).toBeInTheDocument();
    expect(within(fileItem("b.json")).getByRole("combobox", { name: "Import as" })).toHaveValue("watched");
    expect(within(fileItem("c.json")).getByText("This file looks damaged.")).toBeInTheDocument();
    expect(screen.getByLabelText("Choose CSV or JSON files")).toHaveAttribute("accept", expect.stringContaining(".json"));

    mockImportRows.mockImplementation(async ({ target, rows }: Call) => ({
      results: rows.map((r) => ({ row: r.row, status: target === "watched" ? "notFound" : "added" })),
    }));
    await user.click(importButton());
    await screen.findByText("Import finished");
    expect(mockImportRows.mock.calls.map(([call]) => call)).toEqual([
      { target: "ratings", rows: [{ row: 2, imdbId: "tt0113277", rating: 8, date: "2019-05-01" }] },
      { target: "watched", rows: [{ row: 2, tmdbId: 1438, mediaType: "tv", date: "2020-02-03" }] },
    ]);
    const table = screen.getByRole("grid", { name: "Titles not imported" });
    for (const reason of ["TV episode", "Not on TMDB", "Series without an IMDb or TMDB ID"]) {
      expect(within(table).getByText(reason)).toBeInTheDocument();
    }
  });

  it("keeps Import disabled until every list file has an Import as", async () => {
    const user = setup();
    await choose(user, csv("letterboxd-list.csv", lbWatchlist));
    expect(within(fileItem("letterboxd-list.csv")).getByText("Letterboxd list")).toBeInTheDocument();
    expect(importButton()).toBeDisabled();
    await user.selectOptions(screen.getByRole("combobox", { name: "Import as" }), "watched");
    expect(importButton()).toBeEnabled();
    await user.click(importButton());
    await waitFor(() => expect(mockImportRows).toHaveBeenCalledWith({ target: "watched", rows: expect.any(Array) }));
  });

  it("the chip names the current Import as choice, not the file-name default", async () => {
    const user = setup();
    await choose(user, csv("watchlist.csv", lbWatchlist));
    await user.selectOptions(screen.getByRole("combobox", { name: "Import as" }), "watched");
    expect(within(fileItem("watchlist.csv")).getByText("Letterboxd watched")).toBeInTheDocument();
    expect(within(fileItem("watchlist.csv")).queryByText("Letterboxd watchlist")).not.toBeInTheDocument();
  });

  it("turns each refusal and warning code into its sentence, with the row and a grouped count", async () => {
    const user = setup();
    const rows = Array.from({ length: 10_001 }, (_, i) => `2021-03-04,Film ${i},2000,x`);
    await choose(
      user,
      csv("damaged.csv", `${LB_LIST}\n2021-03-04,"Heat,1995,x`),
      csv("big.csv", [LB_LIST, ...rows].join("\n")),
      csv("export.zip", "PK\u0003\u0004\u0014\u0000binary"),
      csv("other.csv", "Title,Score\nHeat,5"),
      csv("empty.csv", LB_LIST),
      csv("watched.csv", `${LB_LIST}\n2021-03-04,Am\uFFFDlie,2001,x`),
    );
    expect(await screen.findByText("This file looks damaged (row 2).")).toBeInTheDocument();
    expect(screen.getByText("10,001 rows; the limit is 10,000 per file. Split it and import each part.")).toBeInTheDocument();
    expect(screen.getByText("That's a ZIP file. Unzip it (double-click) and choose the files inside.")).toBeInTheDocument();
    expect(
      screen.getByText("This isn't an IMDb, Letterboxd or Trakt export. Use the original file, not a copy re-saved in a spreadsheet."),
    ).toBeInTheDocument();
    expect(screen.getByText("This file has no titles.")).toBeInTheDocument();
    expect(
      screen.getByText("Some characters didn't read correctly, so accented titles may not match. Use the original export."),
    ).toBeInTheDocument();
  });

  it("says a file is too big or unreadable without loading it", async () => {
    const user = setup();
    const big = csv("huge.csv", "x");
    Object.defineProperty(big, "size", { value: 10 * 1024 * 1024 + 1 });
    const broken = csv("broken.csv", "x");
    broken.text = () => Promise.reject(new Error("no"));
    await choose(user, big, broken);
    expect(await screen.findByText("This file is over 10 MB. Split it and import each part.")).toBeInTheDocument();
    expect(screen.getByText("This file couldn't be read.")).toBeInTheDocument();
  });

  it("choosing files again replaces the selection", async () => {
    const user = setup();
    await choose(user, csv("imdb-ratings.csv", imdbRatings));
    await choose(user, csv("watchlist.csv", lbWatchlist));
    expect(screen.queryByText("imdb-ratings.csv")).not.toBeInTheDocument();
    expect(importButton()).toHaveTextContent("Import 2 titles");
  });
});

describe("ImportFlow: running", () => {
  it("sends batches of 100, ratings first, one at a time, and the status line advances", async () => {
    const first = deferred<{ results: ImportResult[] }>();
    mockImportRows.mockImplementationOnce(() => first.promise);
    const user = setup();
    await choose(user, csv("watchlist.csv", lbWatchlist), csv("ratings.csv", manyRatings(150)));
    expect(importButton()).toHaveTextContent("Import 152 titles");
    await user.click(importButton());
    expect(await screen.findByRole("progressbar", { name: "Importing" })).toBeInTheDocument();
    expect(status()).toHaveTextContent("0 of 152 titles");
    expect(mockImportRows).toHaveBeenCalledTimes(1);
    const [batch] = mockImportRows.mock.calls[0] as [Call];
    first.resolve(all("added")(batch));
    await waitFor(() => expect(mockImportRows).toHaveBeenCalledTimes(3));
    const calls = (mockImportRows.mock.calls as [Call][]).map(([c]) => [c.target, c.rows.length]);
    expect(calls).toEqual([["ratings", 100], ["ratings", 50], ["watchlist", 2]]);
    expect(mockImportRows.mock.calls[0][0].rows[0]).toEqual({ row: 2, imdbId: "tt1000000", rating: 7, date: "2019-05-01" });
    expect(await screen.findByRole("heading", { name: "Summary" })).toHaveFocus();
    expect(count("Imported")).toBe("152");
    expect(mockRefresh).toHaveBeenCalled();
    expect(client.invalidateQueries).toHaveBeenCalledWith();
  });

  it("Stop finishes the batch in flight, shows the report so far, and Resume carries on", async () => {
    const first = deferred<{ results: ImportResult[] }>();
    mockImportRows.mockImplementationOnce(() => first.promise);
    const user = setup();
    await choose(user, csv("ratings.csv", manyRatings(150)));
    await user.click(importButton());
    await user.click(await screen.findByRole("button", { name: "Stop" }));
    first.resolve(all("added")(mockImportRows.mock.calls[0][0]));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Import stopped");
    expect(alert).toHaveTextContent("100 of 150 titles done");
    expect(mockImportRows).toHaveBeenCalledTimes(1);
    expect(count("Imported")).toBe("100");
    await user.click(within(alert).getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(mockImportRows).toHaveBeenCalledTimes(2));
    expect(mockImportRows.mock.calls[1][0].rows[0].row).toBe(102);
    expect(await screen.findByText("Import finished")).toBeInTheDocument();
    expect(count("Imported")).toBe("150");
  });

  it("stops with the sign-in message when signed out, and refetches the user", async () => {
    mockImportRows.mockResolvedValue({ error: "unauthenticated" });
    const user = setup();
    await choose(user, csv("watchlist.csv", lbWatchlist));
    await user.click(importButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("You've been signed out");
    expect(alert).toHaveTextContent("Sign in, then import the same files again; nothing is added twice.");
    expect(within(alert).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth");
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["user"] });
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  describe("while paused", () => {
    async function pause() {
      mockImportRows.mockResolvedValueOnce({ error: "rateLimited" });
      const user = setup();
      await choose(user, csv("watchlist.csv", lbWatchlist));
      await user.click(importButton());
      const alert = await screen.findByRole("alert");
      return { user, alert };
    }

    it("locks Import as and the file picker so Resume cannot contradict the select", async () => {
      await pause();
      expect(screen.getByRole("combobox", { name: "Import as" })).toBeDisabled();
      expect(screen.getByLabelText("Choose CSV or JSON files")).toBeDisabled();
    });

    it("Start over discards the paused run and returns to the empty file choice", async () => {
      const { user, alert } = await pause();
      await user.click(within(alert).getByRole("button", { name: "Start over" }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByText("watchlist.csv")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Import \d/ })).not.toBeInTheDocument();
      expect(screen.getByLabelText("Choose CSV or JSON files")).toBeEnabled();
    });

    it("offers Start over only while paused", async () => {
      const user = setup();
      await choose(user, csv("watchlist.csv", lbWatchlist));
      expect(screen.queryByRole("button", { name: "Start over" })).not.toBeInTheDocument();
      await user.click(importButton());
      await screen.findByText("Import finished");
      expect(screen.queryByRole("button", { name: "Start over" })).not.toBeInTheDocument();
    });
  });

  it("pauses when rate limited, and Resume re-sends the same batch", async () => {
    mockImportRows.mockResolvedValueOnce({ error: "rateLimited" });
    const user = setup();
    await choose(user, csv("watchlist.csv", lbWatchlist));
    await user.click(importButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("You've imported a lot in the last hour");
    await user.click(within(alert).getByRole("button", { name: "Resume" }));
    await screen.findByText("Import finished");
    expect(mockImportRows.mock.calls[1][0]).toEqual(mockImportRows.mock.calls[0][0]);
  });

  it("pauses when a call throws; a second throw in a row adds the reload hint; Resume re-sends", async () => {
    mockImportRows.mockRejectedValueOnce(new Error("network")).mockRejectedValueOnce(new Error("network"));
    const user = setup();
    await choose(user, csv("watchlist.csv", lbWatchlist));
    await user.click(importButton());
    let alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't reach Watch Wave");
    expect(alert).not.toHaveTextContent("reload the page");
    await user.click(within(alert).getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("reload the page and import the same files again. Nothing is added twice."));
    alert = screen.getByRole("alert");
    await user.click(within(alert).getByRole("button", { name: "Resume" }));
    await screen.findByText("Import finished");
    expect(mockImportRows).toHaveBeenCalledTimes(3);
    expect(mockImportRows.mock.calls[2][0]).toEqual(mockImportRows.mock.calls[0][0]);
  });

  it("pauses when a whole batch comes back failed (TMDB down)", async () => {
    mockImportRows.mockImplementationOnce(async (call: Call) => all("failed")(call));
    const user = setup();
    await choose(user, csv("watchlist.csv", lbWatchlist));
    await user.click(importButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("TMDB isn't answering right now");
  });

  it("re-sends failed rows once after 10 s, and offers Try these again for what still fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockImportRows
      .mockImplementationOnce(async ({ rows }: Call) => ({
        results: rows.map((r, i) => ({ row: r.row, status: i === 0 ? "failed" : "added" })),
      }))
      .mockImplementationOnce(async (call: Call) => all("failed")(call));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <ImportFlow />
      </QueryClientProvider>,
    );
    await user.upload(screen.getByLabelText("Choose CSV or JSON files"), [csv("watchlist.csv", lbWatchlist)]);
    await user.click(importButton());
    await waitFor(() => expect(status()).toHaveTextContent("Checking 1 title again in 10 seconds"));
    expect(mockImportRows).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(RETRY_DELAY_MS));
    await screen.findByText("Import finished");
    expect(mockImportRows).toHaveBeenCalledTimes(2);
    expect(mockImportRows.mock.calls[1][0]).toEqual({ target: "watchlist", rows: [mockImportRows.mock.calls[0][0].rows[0]] });
    expect(count("Couldn't check")).toBe("1");
    await user.click(screen.getByRole("button", { name: "Try these again" }));
    await waitFor(() => expect(mockImportRows).toHaveBeenCalledTimes(3));
    await screen.findByText("Import finished");
    expect(count("Imported")).toBe("2");
    expect(count("Couldn't check")).toBe("0");
  });

  it("does not send a watched row that a ratings file covers, and reports it as already there", async () => {
    const user = setup();
    await choose(user, csv("ratings.csv", lbRatings), csv("watched.csv", lbWatched));
    expect(importButton()).toHaveTextContent("Import 2 titles");
    await user.click(importButton());
    await screen.findByText("Import finished");
    expect((mockImportRows.mock.calls as [Call][]).map(([c]) => [c.target, c.rows.map((r) => r.row)])).toEqual([
      ["ratings", [2]],
      ["watched", [3]],
    ]);
    expect(count("Imported")).toBe("2");
    expect(count("Already in your library")).toBe("1");
  });

  it("warns before the tab closes while running, and not after", async () => {
    const first = deferred<{ results: ImportResult[] }>();
    mockImportRows.mockImplementationOnce(() => first.promise);
    const user = setup();
    await choose(user, csv("watchlist.csv", lbWatchlist));
    await user.click(importButton());
    const running = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(running);
    expect(running.defaultPrevented).toBe(true);
    first.resolve(all("added")(mockImportRows.mock.calls[0][0]));
    await screen.findByText("Import finished");
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});

describe("ImportFlow: the report", () => {
  it("counts every outcome and lists, then downloads, the rows not imported", async () => {
    mockImportRows.mockImplementation(async ({ target, rows }: Call) => ({
      results: rows.map((r): ImportResult => {
        if (target === "watchlist") return { row: r.row, status: r.row === 2 ? "already" : "ambiguous" };
        if ("imdbId" in r && r.imdbId === "tt0306414") return { row: r.row, status: "kept", yours: 6 };
        if ("imdbId" in r && r.imdbId === "tt9999999") return { row: r.row, status: "notFound" };
        return { row: r.row, status: "added" };
      }),
    }));
    let saved: Blob | undefined;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      saved = blob;
      return "blob:report";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {});
    const user = setup();
    await choose(user, csv("imdb-ratings.csv", imdbRatings), csv("watchlist.csv", lbWatchlist));
    await user.click(importButton());
    await screen.findByText("Import finished");

    expect(count("Imported")).toBe("1");
    expect(count("Already in your library")).toBe("1");
    expect(count("Kept your rating")).toBe("1");
    expect(count("Not found")).toBe("2");
    expect(count("Skipped")).toBe("2");
    expect(count("Couldn't check")).toBe("0");
    expect(screen.getByRole("link", { name: "Rated" })).toHaveAttribute("href", "/watchlist?tab=rated");

    const table = screen.getByRole("grid", { name: "Titles not imported" });
    const reasons = within(table).getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("gridcell").at(-1)?.textContent);
    expect(reasons).toEqual(["Kept your rating (6)", "TV episode", "Not on TMDB", "Row couldn't be read", "Several matches on TMDB"]);

    expect(screen.getByText("The downloaded file is in English.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Download the full list (CSV)" }));
    expect(click).toHaveBeenCalledTimes(1);
    // Blob.text() would strip the BOM, which is the point of the check.
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await saved!.arrayBuffer());
    expect(text.startsWith("\uFEFFFile,Row,Title,Year,IMDb ID,Reason\r\n")).toBe(true);
    expect(text).toContain("imdb-ratings.csv,5,'+1,2013,tt9999999,Not on TMDB\r\n");
    expect(text).toContain("watchlist.csv,3,Parasite,2019,,Several matches on TMDB\r\n");
    click.mockRestore();
  });
});
